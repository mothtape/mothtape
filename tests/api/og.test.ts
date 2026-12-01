import { createHash } from "node:crypto";
import { ImageResponse } from "next/og";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OgCard } from "@/core/og";

vi.mock("server-only", () => ({}));

const { default: Image, OgCardView, alt, contentType, size } = await import("@/app/opengraph-image");
const { dailyPuzzle } = await import("@/server/puzzles");

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

/** Puzzle #001's card, written out by hand so the test never re-derives it the way the route does. */
const DAY_ONE: OgCard = { number: "001", title: "Rate-limit CSV exports", date: "2026-12-01" };

/** A card as HTML markup (what Satori turns into the PNG). `null` is the generic card. */
function markup(card: OgCard | null): string {
  return renderToStaticMarkup(createElement(OgCardView, { card }));
}

/** Checks the response is a PNG and returns a digest of its bytes. */
async function pngDigest(res: Response): Promise<string> {
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("image/png");
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect([...bytes.slice(0, 4)]).toEqual(PNG_MAGIC);
  return createHash("sha256").update(bytes).digest("hex");
}

/** The PNG the route must serve for `card`: the same view at the same size (Satori output is deterministic). */
function expectedDigest(card: OgCard | null): Promise<string> {
  return pngDigest(new ImageResponse(createElement(OgCardView, { card }), size));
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

  it("serves today's card as a PNG", async () => {
    expect(await pngDigest(await Image())).toBe(await expectedDigest(DAY_ONE));
  }, 30_000);

  it("renders the puzzle number, the ticket title and the date", () => {
    const html = markup(DAY_ONE);
    expect(html).toContain("Mothtape #001");
    expect(html).toContain("Rate-limit CSV exports");
    expect(html).toContain("2026-12-01");
  });

  it("never renders a code line or a file path from the diff", () => {
    const html = markup(DAY_ONE);
    const diff = dailyPuzzle()!.diff;
    const code = diff.flatMap((f) => f.lines.map((l) => l.text.trim())).filter((t) => t.length >= 8);
    expect(code.some((t) => t.includes("req.ip"))).toBe(true);
    for (const text of code) expect(html).not.toContain(text);
    for (const file of diff) expect(html).not.toContain(file.path);
  });

  it("serves the generic card, not a 404 and not puzzle #001, before the first puzzle day", async () => {
    process.env.MOTHTAPE_TODAY = "2026-11-01";
    const generic = await expectedDigest(null);
    expect(generic).not.toBe(await expectedDigest(DAY_ONE));
    expect(await pngDigest(await Image())).toBe(generic);
  }, 30_000);

  it("the generic card reveals nothing about the schedule", () => {
    const html = markup(null);
    expect(html).toContain("Mothtape");
    expect(html).not.toContain("Mothtape #");
    expect(html).not.toContain("Rate-limit CSV exports");
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
