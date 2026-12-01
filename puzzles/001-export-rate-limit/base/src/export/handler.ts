import type { Clock } from "../lib/clock";
import type { HttpResult } from "../lib/http";

export type ExportRequest = { userId: string; ip: string; format: "csv" };

export type ExportDeps = {
  clock: Clock;
  startExport: (userId: string, format: "csv") => string;
};

export function handleExport(req: ExportRequest, deps: ExportDeps): HttpResult {
  const jobId = deps.startExport(req.userId, req.format);
  return { status: 202, body: { jobId } };
}
