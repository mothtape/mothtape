import type { CheckRun, Finding, GatePolicy, ReviewState } from "./types";

export type Route = "wait" | "fix" | "human" | "eligible";

export type ReadinessInput = {
  headSha: string;
  checks: CheckRun[];
  review: ReviewState;
  findings: Finding[];
  changedFiles: string[];
};

export type Readiness = {
  route: Route;
  reasons: string[];
  /** Open low findings, listed for the maintainer whatever the route. */
  flagged: Finding[];
};

function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*" && glob[i + 1] === "*") {
      re += ".*";
      i++;
    } else if (c === "*") {
      re += "[^/]*";
    } else {
      re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${re}$`);
}

export function matchesProtected(path: string, globs: string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(path));
}

const short = (sha: string) => sha.slice(0, 7);

/**
 * Decides where a pull request goes next. Order matters:
 *   1. wait   — evidence for the head commit is not complete yet (checks running, review missing or stale)
 *   2. fix    — a required check failed or a blocking finding is open: back to the agent
 *   3. human  — the review was skipped, or a protected path changed
 *   4. eligible — every gate passed; a person still merges
 */
export function assessReadiness(input: ReadinessInput, policy: GatePolicy): Readiness {
  const { required_checks, require_review_of_head, block_on } = policy.pull_request;
  const open = input.findings.filter((f) => f.status === "open");
  const flagged = open.filter((f) => !block_on.includes(f.severity));

  const waiting: string[] = [];
  for (const name of required_checks) {
    const run = input.checks.find((c) => c.name === name);
    if (!run) waiting.push(`required check "${name}" has not run on ${short(input.headSha)}`);
    else if (run.status !== "completed") waiting.push(`required check "${name}" is ${run.status.replace("_", " ")}`);
  }
  if (input.review.inProgress) waiting.push("Qodo review is in progress");
  else if (input.review.reviewedSha === null) waiting.push("no completed Qodo review yet");
  else if (require_review_of_head && input.review.reviewedSha !== input.headSha) {
    waiting.push(`Qodo review covers ${short(input.review.reviewedSha)}, head is ${short(input.headSha)}`);
  }
  if (waiting.length) return { route: "wait", reasons: waiting, flagged };

  const fix: string[] = [];
  for (const name of required_checks) {
    const run = input.checks.find((c) => c.name === name)!;
    if (run.conclusion !== "success") fix.push(`required check "${name}" concluded ${run.conclusion}`);
  }
  const blocking = open.filter((f) => block_on.includes(f.severity));
  for (const f of blocking) fix.push(`open ${f.severity} finding: ${f.title}`);
  if (fix.length) return { route: "fix", reasons: fix, flagged };

  const human: string[] = [];
  if (input.review.skipped) human.push("Qodo skipped the review, so there is no review evidence for this head");
  const protectedHits = input.changedFiles.filter((p) => matchesProtected(p, policy.protected_paths));
  for (const p of protectedHits) human.push(`protected path changed: ${p}`);
  if (human.length) return { route: "human", reasons: human, flagged };

  return {
    route: "eligible",
    reasons: [`checks passed and Qodo reviewed ${short(input.headSha)} with no blocking findings`],
    flagged,
  };
}
