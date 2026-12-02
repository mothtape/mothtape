import "server-only";
import { Guess, type Answer, type FindingType } from "@/core/puzzle";
import { MAX_TRIES } from "@/core/tries";
import { answerFor, publicPuzzle, today } from "@/server/puzzles";
import { readTries } from "@/server/tries";

export type Reveal = {
  answer: { file: string; line: number; type: FindingType };
  explanation: string;
  fix: string;
};

/** The part of an answer a player may see once a puzzle is over for them. */
export function revealOf(answer: Answer): Reveal {
  return {
    answer: { file: answer.file, line: answer.line, type: answer.type },
    explanation: answer.explanation,
    fix: answer.fix,
  };
}

export type RevealOutcome =
  | { status: 200; body: Reveal }
  | { status: 400; body: { error: "invalid_id" } }
  | { status: 403; body: { error: "not_yet" } }
  | { status: 404; body: { error: "not_found" } };

/**
 * GET /api/puzzles/<id>/reveal. A dated puzzle reveals once its day is over; today's never does; a
 * practice puzzle (no date) reveals only when the signed tries cookie shows it solved or out of tries.
 * Future and unknown ids are the same 404. `secret` is only needed for practice puzzles, so it may be null
 * otherwise; a practice puzzle with a null secret returns "missing_secret" and the route answers 500.
 */
export function playReveal(request: Request, rawId: string, secret: string | null): RevealOutcome | "missing_secret" {
  const id = Guess.shape.puzzleId.safeParse(rawId);
  if (!id.success) return { status: 400, body: { error: "invalid_id" } };

  const puzzle = publicPuzzle(id.data);
  if (!puzzle) return { status: 404, body: { error: "not_found" } };

  const over = (): RevealOutcome => ({ status: 200, body: revealOf(answerFor(puzzle.id)) });
  const notYet: RevealOutcome = { status: 403, body: { error: "not_yet" } };

  if (puzzle.date !== null) return puzzle.date < today() ? over() : notYet;

  if (!secret) return "missing_secret";
  const state = readTries(request, puzzle.id, secret);
  return state.solved || state.misses >= MAX_TRIES ? over() : notYet;
}
