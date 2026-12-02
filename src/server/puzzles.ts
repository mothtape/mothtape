import "server-only";
import answersJson from "@/generated/answers.json";
import publicJson from "@/generated/puzzles.public.json";
import type { DiffFile } from "@/core/diff";
import { Answer, Guess, type PuzzleMeta } from "@/core/puzzle";
import { isPublic, todayPuzzle, utcToday } from "@/core/schedule";
import { searchPuzzles, type SearchQuery } from "@/core/search";

export type PublicPuzzle = PuzzleMeta & { diff: DiffFile[] };

/** One archive search hit: enough to pick a puzzle, without its ticket or diff. */
export type ArchiveEntry = Pick<PuzzleMeta, "id" | "slug" | "title" | "date" | "language" | "difficulty" | "tags">;

const ALL: PublicPuzzle[] = (publicJson as { puzzles: PublicPuzzle[] }).puzzles;
const ANSWERS = answersJson as Record<string, unknown>;

const PuzzleId = Guess.shape.puzzleId;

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

/**
 * Whether `puzzle` is today's: dated today (UTC). A practice puzzle never is. The same line `/reveal`
 * draws: a dated puzzle reveals once this turns false.
 */
export function isTodaysPuzzle(puzzle: Pick<PuzzleMeta, "date">, day = today()): boolean {
  return puzzle.date === day;
}

/**
 * The puzzle `/play` shows: the one named by `?puzzle=<id>`, else today's. A malformed, unknown or
 * future id is `not_found`, exactly like an unknown one (house rule 3). `isToday` is computed here so the
 * board never needs the date or an answer.
 */
export function playPuzzle(
  raw: string | string[] | undefined,
  day = today(),
): { status: "ok"; puzzle: PublicPuzzle; isToday: boolean } | { status: "none" } | { status: "not_found" } {
  if (raw === undefined) {
    const puzzle = dailyPuzzle(day);
    return puzzle ? { status: "ok", puzzle, isToday: isTodaysPuzzle(puzzle, day) } : { status: "none" };
  }
  const id = PuzzleId.safeParse(raw);
  const puzzle = id.success ? publicPuzzle(id.data, day) : null;
  return puzzle ? { status: "ok", puzzle, isToday: isTodaysPuzzle(puzzle, day) } : { status: "not_found" };
}

export function answerFor(id: string): Answer {
  return Answer.parse(ANSWERS[id]);
}

/**
 * The pull request the landing page draws its sample reading paths over: today's puzzle, public
 * fields only, never anything from its answer. Null before the first puzzle day.
 *
 * Never a practice puzzle: a player can open one at any time, so its answer is as secret as
 * today's (house rule 2), and the hero must not pin, tape or name a line of a puzzle that can
 * still be played. A future puzzle never counts either (house rule 3).
 */
export function heroPuzzle(day = today()): PublicPuzzle | null {
  return dailyPuzzle(day);
}
