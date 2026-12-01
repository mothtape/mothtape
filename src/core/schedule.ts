import type { PuzzleMeta } from "./puzzle";

/** The current UTC day as YYYY-MM-DD. Everyone gets the same daily PR. */
export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Dated puzzles become public on their day; practice puzzles (date null) always are. */
export function isPublic(meta: PuzzleMeta, today: string): boolean {
  return meta.date === null || meta.date <= today;
}

/** The daily PR: the latest dated puzzle that is not in the future. */
export function todayPuzzle(metas: PuzzleMeta[], today: string): PuzzleMeta | null {
  let best: PuzzleMeta | null = null;
  for (const m of metas) {
    if (m.date === null || m.date > today) continue;
    if (!best || m.date > (best.date ?? "")) best = m;
  }
  return best;
}
