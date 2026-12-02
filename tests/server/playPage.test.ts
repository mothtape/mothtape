import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/play/GuessBoard", () => ({ GuessBoard: () => null }));

const { default: PlayPage } = await import("@/app/play/page");
const { playPuzzle } = await import("@/server/puzzles");

/** Renders the page's async child the way React would: PlayPage > Suspense > TodayPR. */
async function render(puzzle?: string) {
  const el = PlayPage({ searchParams: Promise.resolve(puzzle === undefined ? {} : { puzzle }) });
  const suspense = el.props.children;
  const child = suspense.props.children;
  return await child.type(child.props);
}

describe("/play?puzzle=<id>", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-02";
  });
  afterEach(() => {
    delete process.env.MOTHTAPE_TODAY;
  });

  it("is a 404 for a future puzzle", async () => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
    await expect(render("003")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("is a 404 for an unknown or malformed id", async () => {
    await expect(render("999")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(render("abc")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(render("")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows a practice puzzle, which is not today's", async () => {
    await expect(render("004")).resolves.toBeTruthy();
    const found = playPuzzle("004");
    expect(found.status === "ok" && found.isToday).toBe(false);
  });

  it("without ?puzzle stays today's puzzle", () => {
    const found = playPuzzle(undefined);
    expect(found.status).toBe("ok");
    expect(found.status === "ok" && found.isToday).toBe(true);
    expect(found.status === "ok" && found.puzzle.date).toBe("2026-12-02");
  });

  it("marks a past dated puzzle as not today's", () => {
    const found = playPuzzle("001");
    expect(found.status === "ok" && found.isToday).toBe(false);
  });
});
