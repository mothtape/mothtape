import type { PuzzleMeta } from "./puzzle";
import { isPublic } from "./schedule";

export type SearchQuery = {
  text?: string;
  language?: string;
};

function haystack(m: PuzzleMeta): string {
  return [m.title, m.ticket.title, m.language, ...m.tags].join(" ").toLowerCase();
}

/**
 * Searches the public archive. Every word of `text` must appear somewhere in the
 * puzzle's title, ticket title, language or tags. Results are newest first,
 * practice puzzles last. Future puzzles are never returned.
 */
export function searchPuzzles(metas: PuzzleMeta[], q: SearchQuery, today: string): PuzzleMeta[] {
  const words = (q.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const language = q.language?.toLowerCase();

  return metas
    .filter((m) => isPublic(m, today))
    .filter((m) => !language || m.language.toLowerCase() === language)
    .filter((m) => {
      const hay = haystack(m);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => {
      if (a.date === b.date) return a.id.localeCompare(b.id);
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return b.date.localeCompare(a.date);
    });
}
