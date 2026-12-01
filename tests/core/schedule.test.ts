import { describe, expect, it } from "vitest";
import { isPublic, todayPuzzle, utcToday } from "@/core/schedule";
import { searchPuzzles } from "@/core/search";
import type { PuzzleMeta } from "@/core/puzzle";

function meta(id: string, date: string | null, title: string, tags: string[] = []): PuzzleMeta {
  return {
    id,
    slug: `p-${id}`,
    date,
    title,
    language: "typescript",
    difficulty: "easy",
    tags,
    ticket: { number: Number(id), title: `Ticket ${title}`, body: "body", acceptance: ["ok"] },
    rules: [{ id: "R1", text: "rule" }],
  };
}

const METAS = [
  meta("001", "2026-12-01", "Per-user rate limit on exports", ["rate-limit", "api"]),
  meta("002", "2026-12-02", "Paginate the activity feed", ["pagination"]),
  meta("003", "2026-12-03", "Split the bill in cents", ["money"]),
  meta("090", null, "Practice: trim the tag list", ["practice"]),
];

describe("schedule", () => {
  it("formats today's UTC date", () => {
    expect(utcToday(new Date("2026-12-01T23:30:00-05:00"))).toBe("2026-12-02");
  });

  it("future puzzles are not public, past and practice ones are", () => {
    expect(isPublic(METAS[0]!, "2026-12-02")).toBe(true);
    expect(isPublic(METAS[2]!, "2026-12-02")).toBe(false);
    expect(isPublic(METAS[3]!, "2026-12-02")).toBe(true);
  });

  it("today's puzzle is the latest dated puzzle not in the future", () => {
    expect(todayPuzzle(METAS, "2026-12-02")?.id).toBe("002");
    expect(todayPuzzle(METAS, "2026-12-09")?.id).toBe("003");
    expect(todayPuzzle(METAS, "2026-11-30")).toBeNull();
  });
});

describe("searchPuzzles", () => {
  it("finds a known puzzle by title words, case-insensitively", () => {
    expect(searchPuzzles(METAS, { text: "RATE limit" }, "2026-12-02").map((m) => m.id)).toEqual(["001"]);
  });

  it("matches ticket titles and tags", () => {
    expect(searchPuzzles(METAS, { text: "pagination" }, "2026-12-02").map((m) => m.id)).toEqual(["002"]);
  });

  it("never returns a future puzzle", () => {
    expect(searchPuzzles(METAS, { text: "cents" }, "2026-12-02")).toEqual([]);
  });

  it("lists public puzzles newest first, practice last, when there is no query", () => {
    expect(searchPuzzles(METAS, {}, "2026-12-02").map((m) => m.id)).toEqual(["002", "001", "090"]);
  });
});
