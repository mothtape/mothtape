import "server-only";
import { judgeGuess } from "@/core/judge";
import { formatIssues, Guess, type FindingType, type Verdict } from "@/core/puzzle";
import { recordGuess, triesLeft } from "@/core/tries";
import { answerFor, publicPuzzle } from "@/server/puzzles";
import { readTries, triesSetCookie } from "@/server/tries";

export type Reveal = {
  answer: { file: string; line: number; type: FindingType };
  explanation: string;
  fix: string;
};

export type GuessBody =
  | { error: "invalid_body"; issues: string[] }
  | { error: "not_found" }
  | { error: "no_tries_left"; triesLeft: 0 }
  | { error: "invalid_line"; triesLeft: number }
  | { verdict: Verdict; triesLeft: number; reveal?: Reveal };

/** What a guess comes to: the HTTP status, the JSON body and, when a try was judged, the new tries cookie. */
export type GuessOutcome = { status: 200 | 400 | 403 | 404; body: GuessBody; setCookie?: string };

/**
 * Plays one guess for whoever sent `request`, against the tries cookie it carries. POST /api/guess and
 * the MCP tool `submit_guess` both go through here, so a guess is validated, limited and judged the same
 * way whichever door it comes in by. `body` is untrusted; `secret` signs the tries cookie and must
 * already be checked by the caller (see `triesSecret`).
 */
export function playGuess(request: Request, body: unknown, secret: string): GuessOutcome {
  const parsed = Guess.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body", issues: formatIssues(parsed.error) } };

  const guess = parsed.data;
  const puzzle = publicPuzzle(guess.puzzleId);
  if (!puzzle) return { status: 404, body: { error: "not_found" } };

  // The budget is checked before judging, so a player out of tries learns nothing more.
  const tries = readTries(request, puzzle.id, secret);
  if (triesLeft(tries) <= 0) return { status: 403, body: { error: "no_tries_left", triesLeft: 0 } };

  const answer = answerFor(puzzle.id);
  const result = judgeGuess(answer, guess, puzzle.diff);
  if ("error" in result) return { status: 400, body: { ...result, triesLeft: triesLeft(tries) } };

  const next = recordGuess(tries, result.solved);
  const setCookie = triesSetCookie(request, next, secret);
  if (!result.solved) return { status: 200, body: { verdict: result, triesLeft: triesLeft(next) }, setCookie };
  return {
    status: 200,
    body: {
      verdict: result,
      triesLeft: triesLeft(next),
      reveal: {
        answer: { file: answer.file, line: answer.line, type: answer.type },
        explanation: answer.explanation,
        fix: answer.fix,
      },
    },
    setCookie,
  };
}
