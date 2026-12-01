import { allocate, percentOf, type Cents } from "../lib/money";

export type Diner = { name: string };
export type Share = { name: string; owes: Cents };

const LARGE_TABLE = 8;
const SERVICE_CHARGE_PERCENT = 12;
const MAX_TIP_PERCENT = 30;

export function splitBill(subtotal: Cents, diners: Diner[], tipPercent = 0): Share[] {
  if (diners.length === 0) {
    throw new RangeError("diners: a bill needs at least one diner");
  }
  if (!Number.isInteger(tipPercent) || tipPercent < 0 || tipPercent > MAX_TIP_PERCENT) {
    throw new RangeError(`tipPercent: expected a whole number from 0 to ${MAX_TIP_PERCENT}`);
  }
  const service = diners.length >= LARGE_TABLE ? percentOf(subtotal, SERVICE_CHARGE_PERCENT) : 0;
  const withTip = Math.round(subtotal * (1 + tipPercent / 100));
  const shares = allocate(withTip + service, diners.length);
  return diners.map((diner, i) => ({ name: diner.name, owes: shares[i]! }));
}
