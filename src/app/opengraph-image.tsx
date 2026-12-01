import { io } from "next/cache";
import { ImageResponse } from "next/og";
import { ogCard, type OgCard } from "@/core/og";
import { dailyPuzzle, today } from "@/server/puzzles";

// Static on purpose: the alt text is the same on every day, so it says nothing about today's puzzle.
export const alt = "Mothtape, a daily code-review game";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#0a0a0a";
const FG = "#ededed";
const MUTED = "#a3a3a3";

/**
 * The share card. It only receives an `OgCard` (number, title, date), so it has no way to render code.
 * Satori layout: every element with more than one child needs `display: flex`.
 */
export function OgCardView({ card }: { card: OgCard | null }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: BG,
        color: FG,
      }}
    >
      <div style={{ display: "flex", fontSize: 36, color: MUTED }}>
        {card ? `Mothtape #${card.number}` : "Mothtape"}
      </div>
      <div style={{ display: "flex", fontSize: 72, lineHeight: 1.15 }}>
        {card ? card.title : "One PR. One problem. Every day."}
      </div>
      <div style={{ display: "flex", fontSize: 32, color: MUTED }}>
        {card ? card.date : "A daily code-review game"}
      </div>
    </div>
  );
}

export default async function Image() {
  // Today's puzzle depends on the UTC date: keep it out of the build-time prerender.
  await io();
  const day = today();
  const card = ogCard(dailyPuzzle(day), day);
  return new ImageResponse(<OgCardView card={card} />, size);
}
