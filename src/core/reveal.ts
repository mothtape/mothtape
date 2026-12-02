import type { FindingType } from "./puzzle";

export type Pick = { file: string; line: number };
export type Reveal = { answer: Pick & { type: FindingType }; explanation: string; fix: string };

export const UNAVAILABLE_TEXT = "The answer is not available yet.";

/**
 * What the board does about the answer once it knows the player's tries:
 * - `fetch`: a puzzle that is not today's is over for this player; ask the server's `/reveal`.
 * - `today-locked`: today's puzzle is over but its answer stays closed until tomorrow; never ask.
 * - `none`: the round is still on, or the player solved it and already has the answer.
 * The decision only picks whether to ask. The server still decides whether to answer (house rule 1).
 * `isToday` is the server's word on it, combined by `isStillToday` below.
 */
export type RevealDecision = "none" | "fetch" | "today-locked";

/**
 * Whether the puzzle is still today's, from the server's two words: the page's `isToday` (sent again by every
 * render, including a refresh or navigation that keeps the board mounted) and the latest guess's (`null` until
 * a guess answers). A puzzle stops being today's at midnight (UTC) and never becomes today's again, so whichever
 * word says it has stopped wins: an older word from either side cannot keep the answer locked after its day.
 */
export function isStillToday(page: boolean, guess: boolean | null): boolean {
  return page && guess !== false;
}

export function revealDecision(input: { isToday: boolean; triesLeft: number | null; solved: boolean }): RevealDecision {
  if (input.solved || input.triesLeft === null || input.triesLeft > 0) return "none";
  return input.isToday ? "today-locked" : "fetch";
}

export type RevealResult = { kind: "revealed"; reveal: Reveal } | { kind: "unavailable" };

/** Only a 200 with an answer-shaped body reveals; any other status, or a failed fetch (`status` null), does not. */
export function revealResult(status: number | null, body: unknown): RevealResult {
  if (status !== 200 || typeof body !== "object" || body === null) return { kind: "unavailable" };
  const b = body as Record<string, unknown>;
  const a = b.answer as Record<string, unknown> | null | undefined;
  if (
    !a ||
    typeof a.file !== "string" ||
    typeof a.line !== "number" ||
    typeof a.type !== "string" ||
    typeof b.explanation !== "string" ||
    typeof b.fix !== "string"
  ) {
    return { kind: "unavailable" };
  }
  return {
    kind: "revealed",
    reveal: { answer: { file: a.file, line: a.line, type: a.type as FindingType }, explanation: b.explanation, fix: b.fix },
  };
}
