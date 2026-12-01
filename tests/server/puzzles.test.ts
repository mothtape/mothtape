import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** The server module over the real puzzle index (only puzzle 001, dated 2026-12-01, in this branch). */
const real = await import("@/server/puzzles");

const DIFF = [{ path: "src/a.ts", lines: [{ kind: "add", text: "const a = 1;", oldNo: null, newNo: 1 }] }];

function meta(id: string, date: string | null) {
  return {
    id,
    slug: `p-${id}`,
    date,
    title: `Puzzle ${id}`,
    language: "typescript",
    difficulty: "easy",
    tags: [],
    ticket: { number: Number(id), title: `Ticket ${id}`, body: "body", acceptance: ["ok"] },
    rules: [{ id: "R1", text: "rule" }],
    diff: DIFF,
  };
}

function answer(line: number) {
  return { file: "src/a.ts", line, type: "bug", explanation: "secret explanation", fix: "secret fix" };
}

/** The server module, loaded against a stand-in puzzle index. */
async function withIndex(puzzles: ReturnType<typeof meta>[], answers: Record<string, unknown>) {
  vi.resetModules();
  vi.doMock("@/generated/puzzles.public.json", () => ({ default: { puzzles } }));
  vi.doMock("@/generated/answers.json", () => ({ default: answers }));
  return import("@/server/puzzles");
}

afterEach(() => {
  vi.doUnmock("@/generated/puzzles.public.json");
  vi.doUnmock("@/generated/answers.json");
  vi.resetModules();
});

describe("practiceAnswer", () => {
  it("refuses today's dated puzzle in the real index", () => {
    expect(real.practiceAnswer("001")).toBeNull();
  });

  it("refuses dated puzzles, past or future, and unknown ids", async () => {
    const { practiceAnswer } = await withIndex(
      [meta("001", "2026-12-01"), meta("002", "2099-01-01"), meta("090", null)],
      { "001": answer(1), "002": answer(1), "090": answer(1) },
    );
    expect(practiceAnswer("001")).toBeNull();
    expect(practiceAnswer("002")).toBeNull();
    expect(practiceAnswer("999")).toBeNull();
  });

  it("returns only where and what for a practice puzzle, never the explanation or fix", async () => {
    const { practiceAnswer } = await withIndex([meta("090", null)], { "090": answer(1) });
    const pin = practiceAnswer("090");
    expect(pin).toEqual({ file: "src/a.ts", line: 1, type: "bug" });
    expect(JSON.stringify(pin)).not.toContain("secret");
  });
});

describe("heroPuzzle", () => {
  it("without practice puzzles, shows today's puzzle with no answer pin", () => {
    const hero = real.heroPuzzle("2026-12-01");
    expect(hero?.puzzle.id).toBe("001");
    expect(hero?.pin).toBeNull();
  });

  it("never shows a future puzzle", () => {
    expect(real.heroPuzzle("2026-11-30")).toBeNull();
  });

  it("prefers the first practice puzzle, pinned", async () => {
    const { heroPuzzle } = await withIndex(
      [meta("001", "2026-12-01"), meta("090", null), meta("091", null)],
      { "001": answer(1), "090": answer(1), "091": answer(1) },
    );
    const hero = heroPuzzle("2026-12-01");
    expect(hero?.puzzle.id).toBe("090");
    expect(hero?.pin).toEqual({ file: "src/a.ts", line: 1, type: "bug" });
  });
});
