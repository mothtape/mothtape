import "server-only";
import answersJson from "@/generated/answers.json";
import publicJson from "@/generated/puzzles.public.json";
import type { DiffFile } from "@/core/diff";
import { Answer, type PuzzleMeta } from "@/core/puzzle";
import { isPublic, todayPuzzle, utcToday } from "@/core/schedule";
import { searchPuzzles, type SearchQuery } from "@/core/search";

export type PublicPuzzle = PuzzleMeta & { diff: DiffFile[] };

/** One archive search hit: enough to pick a puzzle, without its ticket or diff. */
export type ArchiveEntry = Pick<PuzzleMeta, "id" | "slug" | "title" | "date" | "language" | "difficulty" | "tags">;

const ALL: PublicPuzzle[] = (publicJson as { puzzles: PublicPuzzle[] }).puzzles;
const ANSWERS = answersJson as Record<string, unknown>;

/** Today's UTC date; MOTHTAPE_TODAY pins it for tests and previews. */
export function today(): string {
  return process.env.MOTHTAPE_TODAY ?? utcToday();
}

export function allPublicPuzzles(day = today()): PublicPuzzle[] {
  return ALL.filter((p) => isPublic(p, day));
}

/** A puzzle by id, only if it is already public. Future puzzles behave as if they did not exist. */
export function publicPuzzle(id: string, day = today()): PublicPuzzle | null {
  const p = ALL.find((x) => x.id === id);
  return p && isPublic(p, day) ? p : null;
}

export function dailyPuzzle(day = today()): PublicPuzzle | null {
  const meta = todayPuzzle(ALL, day);
  return meta ? (ALL.find((p) => p.id === meta.id) ?? null) : null;
}

/** The public archive matching `q`, newest first. Future puzzles are never listed. */
export function searchArchive(q: SearchQuery, day = today()): ArchiveEntry[] {
  return searchPuzzles(allPublicPuzzles(day), q, day).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    date: p.date,
    language: p.language,
    difficulty: p.difficulty,
    tags: p.tags,
  }));
}

export function answerFor(id: string): Answer {
  return Answer.parse(ANSWERS[id]);
}

/** Where a problem is and what kind it is: what a practice preview may show, without the explanation. */
export type AnswerPin = Pick<Answer, "file" | "line" | "type">;

/**
 * The answer of a practice puzzle (date null), for showing on the landing page.
 * Returns null for a dated puzzle, today's included, and for an unknown id: a dated answer
 * only ever leaves the server in the reveal of a solving guess.
 */
export function practiceAnswer(id: string): AnswerPin | null {
  const p = ALL.find((x) => x.id === id);
  if (!p || p.date !== null) return null;
  const { file, line, type } = answerFor(id);
  return { file, line, type };
}

/** The pull request the landing page draws its sample reading paths over. */
export type HeroPuzzle = { puzzle: PublicPuzzle; pin: AnswerPin | null };

/**
 * The first practice puzzle with its answer pin; without practice puzzles, today's puzzle
 * with no pin at all. Null when neither exists (a future puzzle never counts).
 */
export function heroPuzzle(day = today()): HeroPuzzle | null {
  const practice = ALL.find((p) => p.date === null);
  if (practice) return { puzzle: practice, pin: practiceAnswer(practice.id) };
  const daily = dailyPuzzle(day);
  return daily ? { puzzle: daily, pin: null } : null;
}
