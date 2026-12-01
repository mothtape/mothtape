import { allocate, percentOf, type Cents } from "../lib/money";

export type Diner = { name: string };
export type Share = { name: string; owes: Cents };

const LARGE_TABLE = 8;
const SERVICE_CHARGE_PERCENT = 12;

export function splitBill(subtotal: Cents, diners: Diner[]): Share[] {
  const service = diners.length >= LARGE_TABLE ? percentOf(subtotal, SERVICE_CHARGE_PERCENT) : 0;
  const shares = allocate(subtotal + service, diners.length);
  return diners.map((diner, i) => ({ name: diner.name, owes: shares[i]! }));
}
