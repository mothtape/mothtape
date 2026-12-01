import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { default: Image, OgCardView, alt, contentType, size } = await import("@/app/opengraph-image");
const { dailyPuzzle, today } = await import("@/server/puzzles");
const { ogCard } = await import("@/core/og");

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

/** The card the route renders today, as HTML markup (what Satori turns into the PNG). */
function todaysMarkup(): string {
  return renderToStaticMarkup(createElement(OgCardView, { card: ogCard(dailyPuzzle(), today()) }));
}

describe("/opengraph-image", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });

  it("exports Open Graph metadata that says nothing about the puzzle", () => {
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(contentType).toBe("image/png");
    expect(alt).not.toContain("Rate-limit");
  });

  it("returns a PNG for today's puzzle", async () => {
    const res = await Image();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 4)]).toEqual(PNG_MAGIC);
  }, 30_000);

  it("renders the puzzle number, the ticket title and the date", () => {
    const html = todaysMarkup();
    expect(html).toContain("Mothtape #001");
    expect(html).toContain("Rate-limit CSV exports");
    expect(html).toContain("2026-12-01");
  });

  it("never renders a code line or a file path from the diff", () => {
    const html = todaysMarkup();
    const diff = dailyPuzzle()!.diff;
    const code = diff.flatMap((f) => f.lines.map((l) => l.text.trim())).filter((t) => t.length >= 8);
    expect(code.some((t) => t.includes("req.ip"))).toBe(true);
    for (const text of code) expect(html).not.toContain(text);
    for (const file of diff) expect(html).not.toContain(file.path);
  });

  it("renders a generic card, not a 404, before the first puzzle day", async () => {
    process.env.MOTHTAPE_TODAY = "2026-11-01";
    const res = await Image();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect([...new Uint8Array(await res.arrayBuffer()).slice(0, 4)]).toEqual(PNG_MAGIC);

    const html = todaysMarkup();
    expect(html).toContain("Mothtape");
    expect(html).not.toContain("#001");
    expect(html).not.toContain("Rate-limit CSV exports");
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
