/** Guesses a player gets per puzzle. The server enforces it; the board only displays it. */
export const MAX_TRIES = 3;

/** A player's progress on one puzzle, as kept in the signed tries cookie. */
export type TriesState = {
  puzzleId: string;
  misses: number;
  solved: boolean;
};

export function freshTries(puzzleId: string): TriesState {
  return { puzzleId, misses: 0, solved: false };
}

export function triesLeft(state: TriesState): number {
  return MAX_TRIES - state.misses;
}

/** The state after one judged guess. Only misses spend the budget. */
export function recordGuess(state: TriesState, solved: boolean): TriesState {
  return solved
    ? { ...state, solved: true }
    : { ...state, misses: Math.min(MAX_TRIES, state.misses + 1) };
}
