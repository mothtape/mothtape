import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { POST } = await import("@/app/api/guess/route");
const { GET } = await import("@/app/api/attempts/route");
const { decodeTries, encodeTries } = await import("@/server/tries");

const HIT = { puzzleId: "001", file: "src/export/handler.ts", line: 17, type: "requirement" };
const MISSES = [14, 15, 16].map((line) => ({ ...HIT, line }));
const COOKIE = "mt_tries_001";

function guess(body: unknown, cookie?: string) {
  return POST(
    new Request("http://test/api/guess", {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie: `${COOKIE}=${cookie}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

function attempts(query: string, cookie?: string) {
  return GET(new Request(`http://test/api/attempts?${query}`, { headers: cookie ? { cookie: `${COOKIE}=${cookie}` } : {} }));
}

/** The tries cookie value a response sets. */
function cookieFrom(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`^${COOKIE}=([^;]+)`));
  if (!match?.[1]) throw new Error(`no ${COOKIE} in: ${header}`);
  return match[1];
}

/** Plays three misses like a script would, carrying the cookie along. */
async function exhaust(): Promise<string> {
  let cookie: string | undefined;
  for (const miss of MISSES) cookie = cookieFrom(await guess(miss, cookie));
  return cookie!;
}

describe("three tries, enforced by the server", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("counts down triesLeft with each miss", async () => {
    let cookie: string | undefined;
    const left: number[] = [];
    for (const miss of MISSES) {
      const res = await guess(miss, cookie);
      expect(res.status).toBe(200);
      left.push((await res.json()).triesLeft);
      cookie = cookieFrom(res);
    }
    expect(left).toEqual([2, 1, 0]);
  });

  it("refuses a fourth guess called directly on the API, even the right answer, and reveals nothing", async () => {
    const cookie = await exhaust();
    const res = await guess(HIT, cookie);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("no_tries_left");
    expect(json.verdict).toBeUndefined();
    expect(json.reveal).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain("req.userId");
  });

  it("keeps refusing past the limit, whatever the guess", async () => {
    const cookie = await exhaust();
    for (const body of [HIT, { ...HIT, type: "bug" }, { ...HIT, line: 400 }, ...MISSES]) {
      expect((await guess(body, cookie)).status).toBe(403);
    }
  });

  it("says whether the puzzle is still today's when it judges, so a page open across midnight learns it", async () => {
    // Puzzle 001 is dated 2026-12-01. Two misses on its day, then the clock passes midnight (UTC).
    let cookie: string | undefined;
    for (const miss of MISSES.slice(0, 2)) {
      const res = await guess(miss, cookie);
      expect((await res.json()).isToday).toBe(true);
      cookie = cookieFrom(res);
    }
    process.env.MOTHTAPE_TODAY = "2026-12-02";
    const last = await guess(MISSES[2], cookie);
    expect(await last.json()).toMatchObject({ triesLeft: 0, isToday: false });

    // Past the limit the refusal says it too.
    const refused = await guess(HIT, cookieFrom(last));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "no_tries_left", triesLeft: 0, isToday: false });
  });

  it("does not spend a try on a line outside the diff", async () => {
    const res = await guess({ ...HIT, line: 400 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_line", triesLeft: 3 });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("solves on the last try and reports the tries left", async () => {
    let cookie: string | undefined;
    for (const miss of MISSES.slice(0, 2)) cookie = cookieFrom(await guess(miss, cookie));
    const res = await guess(HIT, cookie);
    const json = await res.json();
    expect(json.verdict.solved).toBe(true);
    expect(json.triesLeft).toBe(1);
    expect(json.reveal.fix).toContain("req.userId");
  });

  it("sets a signed, httpOnly, SameSite=Lax cookie per puzzle", async () => {
    const header = (await guess(MISSES[0])).headers.get("set-cookie") ?? "";
    expect(header).toMatch(/^mt_tries_001=[\w-]+\.[\w-]+;/);
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
  });

  it("treats a tampered cookie as no cookie", async () => {
    const cookie = await exhaust();
    const [, signature] = cookie.split(".");
    const forged = Buffer.from(JSON.stringify({ puzzleId: "001", misses: 2, solved: true })).toString("base64url");

    // An edited payload with the old signature: a fresh budget, not the forged one.
    expect(await (await attempts("puzzleId=001", `${forged}.${signature}`)).json()).toEqual({ triesLeft: 3, solved: false });
    const res = await guess(MISSES[0], `${forged}.${signature}`);
    expect(res.status).toBe(200);
    expect((await res.json()).triesLeft).toBe(2);

    // A flipped signature, or garbage, is no cookie either.
    const flipped = cookie.slice(0, -1) + (cookie.endsWith("A") ? "B" : "A");
    for (const bad of [flipped, "garbage", `${cookie}.extra`, ""]) {
      expect(await (await attempts("puzzleId=001", bad)).json()).toEqual({ triesLeft: 3, solved: false });
    }
  });

  it("does not accept a cookie signed with another key or written for another puzzle", () => {
    const state = { puzzleId: "001", misses: 3, solved: false };
    const value = encodeTries(state, "key-a");
    expect(decodeTries(value, "001", "key-a")).toEqual(state);
    expect(decodeTries(value, "001", "key-b")).toBeNull();
    expect(decodeTries(value, "002", "key-a")).toBeNull();
  });
});

describe("GET /api/attempts", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });

  it("reports a fresh budget without a cookie", async () => {
    const res = await attempts("puzzleId=001");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ triesLeft: 3, solved: false });
  });

  it("reports the real budget after misses and after a solve", async () => {
    expect(await (await attempts("puzzleId=001", await exhaust())).json()).toEqual({ triesLeft: 0, solved: false });

    const solved = cookieFrom(await guess(HIT));
    expect(await (await attempts("puzzleId=001", solved)).json()).toEqual({ triesLeft: 3, solved: true });
  });

  it("rejects a bad id with 400", async () => {
    for (const query of ["", "puzzleId=1", "puzzleId=abc", "puzzleId=0001"]) {
      expect((await attempts(query)).status).toBe(400);
    }
  });

  it("404s an unknown or future puzzle", async () => {
    expect((await attempts("puzzleId=999")).status).toBe(404);
    process.env.MOTHTAPE_TODAY = "2026-11-30";
    expect((await attempts("puzzleId=001")).status).toBe(404);
  });
});

describe("MOTHTAPE_SECRET in production", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is required: both routes answer 500 instead of falling back to a default key", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOTHTAPE_SECRET", "");
    const res = await guess(HIT);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("server_misconfigured");
    expect((await attempts("puzzleId=001")).status).toBe(500);
  });

  it("signs with the configured secret, so development cookies do not carry over", async () => {
    const devCookie = await exhaust();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOTHTAPE_SECRET", "a-real-production-secret");
    expect(await (await attempts("puzzleId=001", devCookie)).json()).toEqual({ triesLeft: 3, solved: false });

    const res = await guess(MISSES[0]);
    expect(res.status).toBe(200);
    const prodCookie = cookieFrom(res);
    expect(await (await attempts("puzzleId=001", prodCookie)).json()).toEqual({ triesLeft: 2, solved: false });
  });
});
