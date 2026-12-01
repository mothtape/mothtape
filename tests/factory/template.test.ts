import { describe, expect, it } from "vitest";
import { acceptanceCriteria, fill, slugify } from "../../factory/lib/template";

describe("fill", () => {
  it("replaces placeholders", () => {
    expect(fill("Ticket #{{n}}: {{t}}", { n: 7, t: "Add archive" })).toBe("Ticket #7: Add archive");
  });

  it("throws on a missing value instead of shipping a prompt with a hole", () => {
    expect(() => fill("{{a}} {{b}}", { a: 1 })).toThrow(/b/);
  });
});

describe("slugify", () => {
  it("makes branch-safe slugs", () => {
    expect(slugify("Search the archive by tag & language!")).toBe("search-the-archive-by-tag-language");
  });
});

describe("acceptanceCriteria", () => {
  it("reads the criteria section of an issue-form ticket", () => {
    const body = [
      "### Goal",
      "Players can find old puzzles.",
      "",
      "### Acceptance criteria",
      "",
      "- [ ] `/archive` lists public puzzles, newest first",
      "- [ ] future puzzles never appear",
      "1. empty search shows a friendly message",
      "",
      "### Out of scope",
      "",
      "_No response_",
    ].join("\n");
    expect(acceptanceCriteria(body)).toEqual([
      "`/archive` lists public puzzles, newest first",
      "future puzzles never appear",
      "empty search shows a friendly message",
    ]);
  });

  it("returns nothing when a ticket has no criteria", () => {
    expect(acceptanceCriteria("### Goal\nDo things")).toEqual([]);
  });
});
