import "server-only";
import answersJson from "@/generated/answers.json";
import publicJson from "@/generated/puzzles.public.json";
import type { DiffFile } from "@/core/diff";
import { Answer, type PuzzleMeta } from "@/core/puzzle";
import { isPublic, todayPuzzle, utcToday } from "@/core/schedule";

export type PublicPuzzle = PuzzleMeta & { diff: DiffFile[] };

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

export function answerFor(id: string): Answer {
  return Answer.parse(ANSWERS[id]);
}
