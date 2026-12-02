import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FINDING_LABELS } from "@/core/labels";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: async () => {} }));

const { HeroBoardLoader } = await import("@/components/landing/HeroBoardLoader");
const server = await import("@/server/puzzles");

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * The landing hero as the server builds it on `day`: the markup it renders and the props it hands
 * the client board (those are serialized into the page, so they reach the browser too).
 */
async function hero(day: string) {
  vi.stubEnv("MOTHTAPE_TODAY", day);
  const el = await HeroBoardLoader();
  if (!el) return null;
  return { html: renderToStaticMarkup(el), props: JSON.stringify(el.props) };
}

describe("HeroBoardLoader", () => {
  it("draws today's PR and says the paths mark no line", async () => {
    const day = "2026-12-01";
    const today = server.dailyPuzzle(day);
    const h = await hero(day);
    expect(h?.html).toContain(`PR #${today?.ticket.number}`);
    expect(h?.html).toContain("The paths mark no line");
    expect(h?.props).toContain(`"ticket":${today?.ticket.number}`);  });

  it("hands the browser no answer, neither today's nor any practice puzzle's", async () => {
    const day = "2026-12-01";
    const playable = server.allPublicPuzzles(day);
    // The real index has practice puzzles: the case where the old hero pinned one's answer.
    expect(playable.some((p) => p.date === null)).toBe(true);

    const h = await hero(day);
    expect(h).not.toBeNull();
    for (const p of playable) {
      const a = server.answerFor(p.id);
      expect(h?.html, p.id).not.toContain(`line ${a.line}`);
      for (const secret of [a.explanation, a.fix]) {
        expect(h?.html, p.id).not.toContain(secret);
        expect(h?.props, p.id).not.toContain(JSON.stringify(secret).slice(1, -1));
      }
    }
    for (const label of Object.values(FINDING_LABELS)) expect(h?.html).not.toContain(label);
    expect(h?.html).not.toMatch(/practice/i);
    expect(h?.props).not.toMatch(/"(pin|answer|line|type|explanation|fix)":/);
  });

  it("is absent before the first puzzle day, with no practice puzzle in its place", async () => {
    expect(await hero("2026-11-30")).toBeNull();
  });
});
