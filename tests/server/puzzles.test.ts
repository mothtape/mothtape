import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The server module over the real puzzle index: dated puzzles from 001 (2026-12-01) on, plus practice
 * puzzles (date null). Tests of a branch that needs a particular index use `withIndex` instead.
 */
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

describe("heroPuzzle", () => {
  /**
   * Practice puzzles first in the index (where the old hero picked one), then 001 today (2026-12-01)
   * and 002 tomorrow. Every answer is marked with its puzzle's id, so a leak names its source.
   */
  const mixed = () =>
    withIndex([meta("090", null), meta("001", "2026-12-01"), meta("002", "2026-12-02"), meta("091", null)], {
      "090": markedAnswer("090", 4090),
      "001": markedAnswer("001", 4001),
      "002": markedAnswer("002", 4002),
      "091": markedAnswer("091", 4091),
    });

  function markedAnswer(id: string, line: number) {
    return { file: `src/answer-${id}.ts`, line, type: "rule", explanation: `explains ${id}`, fix: `fixes ${id}` };
  }

  it("is today's puzzle even when practice puzzles come first, never tomorrow's", async () => {
    const { heroPuzzle } = await mixed();
    const hero = heroPuzzle("2026-12-01");
    expect(hero?.id).toBe("001");
    expect(hero?.date).toBe("2026-12-01");
  });

  it("carries no answer, neither today's nor a practice puzzle's", async () => {
    const { heroPuzzle } = await mixed();
    const json = JSON.stringify(heroPuzzle("2026-12-01"));
    for (const id of ["090", "091", "001", "002"]) {
      for (const leak of [`answer-${id}`, `4${id}`, `explains ${id}`, `fixes ${id}`]) {
        expect(json, leak).not.toContain(leak);
      }
    }
    expect(json).not.toMatch(/"(pin|answer|line|type|explanation|fix)":/);
  });

  it("before the first puzzle day is null, never a practice puzzle instead", async () => {
    const { heroPuzzle } = await mixed();
    expect(heroPuzzle("2026-11-30")).toBeNull();
  });

  it("in the real index, which has practice puzzles, is the day's dated puzzle or nothing", () => {
    expect(real.allPublicPuzzles("2026-11-30").some((p) => p.date === null)).toBe(true);
    expect(real.heroPuzzle("2026-11-30")).toBeNull();
    for (const day of ["2026-12-01", "2026-12-02", "2027-06-01"]) {
      const hero = real.heroPuzzle(day);
      expect(hero?.date, day).not.toBeNull();
      expect(hero, day).toEqual(real.dailyPuzzle(day));
    }
  });
});
