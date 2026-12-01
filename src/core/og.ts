import type { PuzzleMeta } from "./puzzle";
import { isPublic } from "./schedule";

/** What the Open Graph card may show: the puzzle number, the ticket title and the date. Nothing else. */
export type OgCard = {
  number: string;
  title: string;
  date: string;
};

/**
 * The share card for a daily puzzle, or `null` for the generic card.
 * Copies exactly three fields so the diff (and with it the answer line) never reaches the image.
 * Practice puzzles (no date) and future puzzles get no card.
 */
export function ogCard(meta: PuzzleMeta | null, today: string): OgCard | null {
  if (!meta || meta.date === null || !isPublic(meta, today)) return null;
  return { number: meta.id, title: meta.ticket.title, date: meta.date };
}
