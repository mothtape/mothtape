import { findNewLine, type DiffFile } from "./diff";
import type { Answer, Guess, Verdict } from "./puzzle";

export type JudgeResult = Verdict | { error: "invalid_line" };

/**
 * Judges a guess against the answer key.
 * A guess must point at a new-side line (added or context) of a file in the diff.
 * The type only counts when the line is right, so a wrong line never reveals the type.
 */
export function judgeGuess(answer: Answer, guess: Guess, diff: DiffFile[]): JudgeResult {
  if (!findNewLine(diff, guess.file, guess.line)) return { error: "invalid_line" };

  const targets = [{ file: answer.file, line: answer.line }, ...(answer.accept ?? [])];
  const lineHit = targets.some((t) => t.file === guess.file && t.line === guess.line);
  const typeHit = lineHit && guess.type === answer.type;
  return { lineHit, typeHit, solved: lineHit && typeHit };
}
