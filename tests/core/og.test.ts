import { describe, expect, it } from "vitest";
import { ogCard, siteUrl } from "@/core/og";
import { todayPuzzle } from "@/core/schedule";
import type { PuzzleMeta } from "@/core/puzzle";
import type { DiffFile } from "@/core/diff";

function meta(id: string, date: string | null, ticketTitle: string): PuzzleMeta {
  return {
    id,
    slug: `p-${id}`,
    date,
    title: `Puzzle ${id}`,
    language: "typescript",
    difficulty: "easy",
    tags: [],
    ticket: { number: 400 + Number(id), title: ticketTitle, body: "body", acceptance: ["ok"] },
    rules: [{ id: "R1", text: "rule" }],
  };
}

const METAS = [
  meta("001", "2026-12-01", "Rate-limit CSV exports"),
  meta("002", "2026-12-02", "Paginate the activity feed"),
  meta("003", "2026-12-03", "Split the bill in cents"),
  meta("090", null, "Trim the tag list"),
];

describe("ogCard", () => {
  it("shows the puzzle number, the ticket title and the date of today's puzzle, and nothing else", () => {
    const card = ogCard(todayPuzzle(METAS, "2026-12-02"), "2026-12-02");
    expect(card).toEqual({ number: "002", title: "Paginate the activity feed", date: "2026-12-02" });
    expect(Object.keys(card!).sort()).toEqual(["date", "number", "title"]);
  });

  it("uses the ticket title, not the puzzle's internal title", () => {
    expect(ogCard(METAS[0]!, "2026-12-01")?.title).toBe("Rate-limit CSV exports");
  });

  it("is null (generic card) before the first puzzle day", () => {
    expect(ogCard(todayPuzzle(METAS, "2026-11-30"), "2026-11-30")).toBeNull();
  });

  it("never makes a card for a practice puzzle", () => {
    expect(ogCard(METAS[3]!, "2026-12-02")).toBeNull();
  });

  it("never makes a card for a future puzzle, even when handed one", () => {
    expect(ogCard(METAS[2]!, "2026-12-02")).toBeNull();
    expect(JSON.stringify(ogCard(todayPuzzle(METAS, "2026-12-02"), "2026-12-02"))).not.toContain("cents");
  });

  it("drops the diff: no code line or file path reaches the card", () => {
    const diff: DiffFile[] = [
      {
        path: "src/export/handler.ts",
        lines: [
          { kind: "hunk", text: "@@ -1,2 +1,2 @@", oldNo: null, newNo: null },
          { kind: "del", text: "const key = user.id;", oldNo: 1, newNo: null },
          { kind: "add", text: "const key = req.ip;", oldNo: null, newNo: 1 },
        ],
      },
    ];
    const json = JSON.stringify(ogCard({ ...METAS[0]!, diff } as PuzzleMeta, "2026-12-01"));
    expect(json).not.toContain("src/export/handler.ts");
    for (const line of diff[0]!.lines) expect(json).not.toContain(line.text);
  });
});

describe("siteUrl", () => {
  it("is the production address on Vercel", () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "mothtape.example" }).href).toBe("https://mothtape.example/");
  });

  it("does not follow the server port, so the build-time shell and the per-request render agree", () => {
    // `next build` runs without PORT; `next start -p 3100` sets it. A different origin means a second og:image tag.
    const atBuild = siteUrl({});
    const atRequest = siteUrl({ PORT: "3100" });
    expect(atRequest.href).toBe(atBuild.href);
    expect(atBuild.href).toBe("http://localhost:3000/");
  });
});
