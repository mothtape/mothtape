import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { POST } = await import("@/app/api/guess/route");
const { GET: searchGET } = await import("@/app/api/puzzles/route");
const { GET: todayGET } = await import("@/app/api/puzzles/today/route");

function post(body: unknown, raw = false) {
  return POST(
    new Request("http://test/api/guess", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );
}

const HIT = { puzzleId: "001", file: "src/export/handler.ts", line: 17, type: "requirement" };

describe("POST /api/guess", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });

  it("solves today's puzzle and reveals the explanation", async () => {
    const res = await post(HIT);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.verdict).toEqual({ lineHit: true, typeHit: true, solved: true });
    expect(json.reveal.answer).toEqual({ file: "src/export/handler.ts", line: 17, type: "requirement" });
    expect(json.triesLeft).toBe(3);
  });

  it("does not reveal anything on a miss", async () => {
    const res = await post({ ...HIT, line: 16 });
    const json = await res.json();
    expect(json.verdict.solved).toBe(false);
    expect(json.reveal).toBeUndefined();
    expect(json.triesLeft).toBe(2);
  });

  it("right line, wrong type: lineHit only, no reveal", async () => {
    const json = await (await post({ ...HIT, type: "bug" })).json();
    expect(json.verdict).toEqual({ lineHit: true, typeHit: false, solved: false });
    expect(json.reveal).toBeUndefined();
  });

  it("rejects a guess on a deleted line or outside the diff with 400 invalid_line", async () => {
    const res = await post({ ...HIT, line: 400 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_line");
  });

  it("rejects malformed bodies with 400 invalid_body", async () => {
    for (const bad of [{}, { ...HIT, type: "style" }, { ...HIT, line: -1 }, { ...HIT, puzzleId: "1" }]) {
      const res = await post(bad);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("invalid_body");
    }
    const res = await post("{not json", true);
    expect(res.status).toBe(400);
  });

  it("treats a future puzzle as unknown (404) and does not judge it", async () => {
    process.env.MOTHTAPE_TODAY = "2026-11-30";
    const res = await post(HIT);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/puzzles and /api/puzzles/today", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });

  it("finds the export puzzle by search text", async () => {
    const json = await (await searchGET(new Request("http://test/api/puzzles?q=rate+limit"))).json();
    expect(json.results.map((r: { id: string }) => r.id)).toContain("001");
  });

  it("today's puzzle carries the diff but never the answer", async () => {
    const json = await (await todayGET()).json();
    expect(json.puzzle.id).toBe("001");
    expect(json.puzzle.diff[0].path).toBe("src/export/handler.ts");
    expect(JSON.stringify(json)).not.toContain("explanation");
  });

  it("404 before the first puzzle day", async () => {
    process.env.MOTHTAPE_TODAY = "2026-11-01";
    expect((await todayGET()).status).toBe(404);
  });
});
