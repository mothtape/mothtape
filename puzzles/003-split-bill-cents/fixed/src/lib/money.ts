/** An amount of money in integer cents. */
export type Cents = number;

/** `pct` percent of an amount, rounded half up to the cent, in integer math. */
export function percentOf(amount: Cents, pct: number): Cents {
  return Math.floor((amount * pct + 50) / 100);
}

/**
 * Splits an amount into `parts` shares that differ by at most one cent and sum
 * exactly to the amount. Leftover cents go to the first shares.
 */
export function allocate(amount: Cents, parts: number): Cents[] {
  const base = Math.floor(amount / parts);
  const leftover = amount - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < leftover ? 1 : 0));
}
