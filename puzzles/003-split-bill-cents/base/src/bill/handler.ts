import { httpError, type HttpResult } from "../lib/http";
import { splitBill, type Diner } from "./split";

export type SplitRequest = { subtotal: number; diners: Diner[] };

export function handleSplit(req: SplitRequest): HttpResult {
  if (!Number.isInteger(req.subtotal) || req.subtotal <= 0) {
    return httpError(400, "invalid_subtotal");
  }
  return { status: 200, body: { shares: splitBill(req.subtotal, req.diners) } };
}
