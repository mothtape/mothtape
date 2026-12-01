import type { Clock } from "../lib/clock";
import { httpError, type HttpResult } from "../lib/http";

export type ExportRequest = { userId: string; ip: string; format: "csv" };

export type ExportDeps = {
  clock: Clock;
  startExport: (userId: string, format: "csv") => string;
  recent: Map<string, number[]>;
};

const LIMIT = 5;
const WINDOW_MS = 60 * 60 * 1000;

export function handleExport(req: ExportRequest, deps: ExportDeps): HttpResult {
  const now = deps.clock.now();
  const key = req.userId;
  const stamps = (deps.recent.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (stamps.length >= LIMIT) {
    const retryAfter = Math.ceil((stamps[0]! + WINDOW_MS - now) / 1000);
    return httpError(429, "export_rate_limited", { "Retry-After": String(retryAfter) });
  }
  stamps.push(now);
  deps.recent.set(key, stamps);
  const jobId = deps.startExport(req.userId, req.format);
  return { status: 202, body: { jobId } };
}
