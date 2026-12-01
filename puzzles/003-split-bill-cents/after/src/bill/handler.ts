import { httpError, type HttpResult } from "../lib/http";
import { splitBill, type Diner } from "./split";

export type SplitRequest = { subtotal: number; diners: Diner[]; tipPercent?: number };

export function handleSplit(req: SplitRequest): HttpResult {
  if (!Number.isInteger(req.subtotal) || req.subtotal <= 0) {
    return httpError(400, "invalid_subtotal");
  }
  try {
    const shares = splitBill(req.subtotal, req.diners, req.tipPercent);
    return { status: 200, body: { shares } };
  } catch (err) {
    if (err instanceof RangeError) return httpError(400, "invalid_split");
    throw err;
  }
}
