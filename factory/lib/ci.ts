import { requiredRun } from "./readiness";
import { run } from "./sh";
import type { CheckRun } from "./types";

/** A failed required check, with what the runner needs to fetch its log and rerun it. */
export type FailedJob = {
  name: string;
  conclusion: string;
  /** The check's page, or null when GitHub gave none. */
  url: string | null;
  /** The workflow run to rerun, or null when the check's URL names none. */
  runId: number | null;
  /** The Actions job whose log explains the failure (GitHub gives a job's check run the job's id). */
  jobId: number;
};

const JOB_URL = /\/actions\/runs\/(\d+)\/job\/(\d+)/;

/** The run and job ids in a GitHub Actions job URL, or null for anything else. */
export function jobOf(url: string | null | undefined): { runId: number; jobId: number } | null {
  const m = url ? JOB_URL.exec(url) : null;
  return m ? { runId: Number(m[1]), jobId: Number(m[2]) } : null;
}

/**
 * The required checks whose latest GitHub Actions run on `headSha` completed without success.
 * This is the rule readiness uses to send a PR to `fix`, so every check that put the PR there
 * is triaged: a skipped, neutral or action_required job too, and a check whose URL is not a
 * job URL (its log is then read by the check run's own id, which is the job's id).
 */
export function failedRequiredJobs(checks: CheckRun[], required: string[], headSha: string): FailedJob[] {
  const out: FailedJob[] = [];
  for (const name of required) {
    const r = requiredRun(checks, name, headSha);
    if (!r || r.status !== "completed" || r.conclusion === "success") continue;
    const ids = jobOf(r.details_url);
    out.push({ name, conclusion: r.conclusion ?? "none", url: r.details_url ?? null, runId: ids?.runId ?? null, jobId: ids?.jobId ?? r.id });
  }
  return out;
}

const TIMESTAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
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
