import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { GET } = await import("@/app/api/puzzles/[id]/reveal/route");
const { POST } = await import("@/app/api/guess/route");
const { encodeTries, triesCookieName, triesSecret } = await import("@/server/tries");
const { answerFor } = await import("@/server/puzzles");

const SECRET = triesSecret()!;
const PRACTICE = "004";

function reveal(id: string, cookie?: string) {
  return GET(new Request(`http://test/api/puzzles/${id}/reveal`, { headers: cookie ? { cookie } : {} }), {
    params: Promise.resolve({ id }),
  } as never);
}
const cookieFor = (id: string, misses: number, solved = false, secret = SECRET) =>
  `${triesCookieName(id)}=${encodeTries({ puzzleId: id, misses, solved }, secret)}`;

describe("GET /api/puzzles/<id>/reveal", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-02";
  });

  it("reveals a puzzle dated before today to anyone", async () => {
    const res = await reveal("001");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toEqual({ file: "src/export/handler.ts", line: 17, type: "requirement" });
    expect(typeof json.explanation).toBe("string");
    expect(typeof json.fix).toBe("string");
  });

  it("never reveals today's puzzle, even with a solved cookie", async () => {
    for (const cookie of [undefined, cookieFor("002", 0, true), cookieFor("002", 3)]) {
      const res = await reveal("002", cookie);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "not_yet" });
    }
  });

  it("answers a future id exactly like an unknown id", async () => {
    const future = await reveal("003", cookieFor("003", 3, true));
    const unknown = await reveal("999");
    expect(future.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await future.text()).toBe(await unknown.text());
  });

  it("400 invalid_id for a malformed id", async () => {
    for (const bad of ["abc", "1", "0001", "..%2F001"]) {
      const res = await reveal(bad);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_id" });
    }
  });

  it("practice puzzle: 403 with no cookie, 0 or 2 misses; 200 after 3 misses or a solve", async () => {
    for (const cookie of [undefined, cookieFor(PRACTICE, 0), cookieFor(PRACTICE, 2)]) {
      const res = await reveal(PRACTICE, cookie);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "not_yet" });
    }
    for (const cookie of [cookieFor(PRACTICE, 3), cookieFor(PRACTICE, 1, true)]) {
      const res = await reveal(PRACTICE, cookie);
      expect(res.status).toBe(200);
      expect((await res.json()).answer.file).toBe(answerFor(PRACTICE).file);
    }
  });

  it("practice puzzle: forged cookies do not reveal", async () => {
    const name = triesCookieName(PRACTICE);
    const [goodPayload, goodSig] = cookieFor(PRACTICE, 3).split("=")[1]!.split(".");
    const tamperedPayload = Buffer.from(JSON.stringify({ puzzleId: PRACTICE, misses: 3, solved: true })).toString(
      "base64url",
    );
    const forged = [
      `${name}=${goodPayload}.AAAA`,
      `${name}=${tamperedPayload}.${goodSig}`,
      `${name}=${encodeTries({ puzzleId: "005", misses: 3, solved: true }, SECRET)}`,
      cookieFor(PRACTICE, 3, true, "not-the-secret"),
      `${name}=garbage`,
    ];
    for (const cookie of forged) {
      const res = await reveal(PRACTICE, cookie);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "not_yet" });
    }
  });

  it("agrees with /api/guess: three real misses unlock the practice puzzle", async () => {
    let cookie = "";
    const miss = { puzzleId: PRACTICE, file: answerFor(PRACTICE).file, line: answerFor(PRACTICE).line, type: "bug" };
    for (let i = 0; i < 3; i++) {
      expect((await reveal(PRACTICE, cookie)).status).toBe(403);
      const res = await POST(
        new Request("http://test/api/guess", {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(miss),
        }),
      );
      expect(res.status).toBe(200);
      cookie = res.headers.get("set-cookie")!.split(";")[0]!;
    }
    expect((await reveal(PRACTICE, cookie)).status).toBe(200);
  });

  it("practice puzzle with no secret in production is a 500; dated puzzles still reveal", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOTHTAPE_SECRET", "");
    try {
      expect((await reveal(PRACTICE)).status).toBe(500);
      expect((await reveal("001")).status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
