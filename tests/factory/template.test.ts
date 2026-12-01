import { describe, expect, it } from "vitest";
import { acceptanceCriteria, fill, pullContext, slugify, ticketText } from "../../factory/lib/template";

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

describe("pullContext", () => {
  const pr = { number: 11, title: "Factory runner", url: "https://x/pull/11", body: "Builds the factory.\n" };
  const t9 = { number: 9, title: "OG image", url: "https://x/9", body: "### Acceptance criteria\n- [ ] a\n" };
  const t12 = { number: 12, title: "Archive", url: "https://x/12", body: "### Acceptance criteria\n- [ ] b\n" };

  it("gives the agent every ticket the PR closes, not just the first", () => {
    const out = pullContext(pr, [t9, t12]);
    expect(out).toContain(ticketText(t9));
    expect(out).toContain(ticketText(t12));
    expect(out).not.toContain("Builds the factory");
  });

  it("gives the agent the PR description when the PR closes no ticket", () => {
    expect(pullContext(pr, [])).toBe(
      "(the PR closes no ticket: judge by its description below and AGENTS.md)\n\nPR #11 Factory runner\nhttps://x/pull/11\n\nBuilds the factory.",
    );
    expect(pullContext({ ...pr, body: null }, [])).toContain("(the description is empty)");
  });
});

describe("ticketText", () => {
  it("gives the agent the number, title, link and full body", () => {
    const t = ticketText({ number: 9, title: "OG image", url: "https://x/9", body: "### Acceptance criteria\n- [ ] Does not touch layout.tsx\n" });
    expect(t).toBe("#9 OG image\nhttps://x/9\n\n### Acceptance criteria\n- [ ] Does not touch layout.tsx");
  });
});
