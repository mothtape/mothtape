import { requiredRun } from "./readiness";
import { run } from "./sh";
import type { CheckRun } from "./types";

/** A failed required check, with what the runner needs to fetch its log and rerun it. */
export type FailedJob = {
  name: string;
  conclusion: string;
  url: string;
  runId: number;
  jobId: number;
};

const JOB_URL = /\/actions\/runs\/(\d+)\/job\/(\d+)/;

/** The run and job ids in a GitHub Actions job URL, or null for anything else. */
export function jobOf(url: string | null | undefined): { runId: number; jobId: number } | null {
  const m = url ? JOB_URL.exec(url) : null;
  return m ? { runId: Number(m[1]), jobId: Number(m[2]) } : null;
}

const FAILED = new Set(["failure", "timed_out", "cancelled"]);

/** The required checks that ran on `headSha` (by GitHub Actions) and did not pass. */
export function failedRequiredJobs(checks: CheckRun[], required: string[], headSha: string): FailedJob[] {
  const out: FailedJob[] = [];
  for (const name of required) {
    const r = requiredRun(checks, name, headSha);
    if (!r || r.status !== "completed" || !r.conclusion || !FAILED.has(r.conclusion)) continue;
    const ids = jobOf(r.details_url);
    if (ids) out.push({ name, conclusion: r.conclusion, url: r.details_url!, ...ids });
  }
  return out;
}

const TIMESTAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const MARKER = /##\[error\]|\berror\b|\bfail(ed|ure)?\b|✘|×|\bexpected\b|\breceived\b|timed? ?out|exit code [1-9]/i;

/**
 * The part of a job log that explains the failure: every line near an error marker
 * (assertion, "Error", "failed", ##[error], non-zero exit), with timestamps and colour codes
 * stripped, at most `maxLines` lines. Without any marker, the log's last lines.
 * The excerpt is evidence for the agent, so lines are copied, never summarised.
 */
export function logExcerpt(log: string, maxLines = 120, context = 6): string {
  const lines = log.split(/\r?\n/).map((l) => l.replace(ANSI, "").replace(TIMESTAMP, "").trimEnd());
  const keep = new Set<number>();
  lines.forEach((l, i) => {
    if (!MARKER.test(l)) return;
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++) keep.add(j);
  });
  const picked = keep.size ? [...keep].sort((a, b) => a - b) : lines.map((_, i) => i).slice(-maxLines);
  const out: string[] = [];
  let prev = -2;
  for (const i of picked) {
    if (out.length >= maxLines) {
      out.push("…");
      break;
    }
    if (i !== prev + 1 && out.length) out.push("…");
    out.push(lines[i]!);
    prev = i;
  }
  return out.join("\n");
}

/** The job's full log text (the runner holds the token; the agent never calls GitHub). */
export function jobLog(repo: string, jobId: number): string | null {
  const r = run("gh", ["api", `repos/${repo}/actions/jobs/${jobId}/logs`]);
  return r.code === 0 ? r.stdout : null;
}

/** Reruns only the failed jobs of a workflow run (for a failure the evidence puts on the environment). */
export function rerunFailed(repo: string, runId: number): boolean {
  return run("gh", ["run", "rerun", String(runId), "--failed", "--repo", repo]).code === 0;
}
