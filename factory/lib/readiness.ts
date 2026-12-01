import type { CheckRun, Finding, GatePolicy, ReviewState } from "./types";

export type Route = "wait" | "fix" | "human" | "eligible";

export type ReadinessInput = {
  headSha: string;
  /** The PR comes from a fork. The factory only works on branches in this repository. */
  fork: boolean;
  checks: CheckRun[];
  review: ReviewState;
  findings: Finding[];
  /** Paths the PR changes, as far as GitHub would list them. */
  changedFiles: string[];
  /** How many files the PR changes according to GitHub; more than listed means some went unseen. */
  changedFileCount: number;
};

export const FORK_REASON = "fork pull requests are reviewed by a person";

/** Only GitHub Actions can produce a required check; another app could post one with the same name. */
const TRUSTED_CHECK_APP = "github-actions";

/** The latest run of `name` that GitHub Actions produced on exactly `headSha`. */
export function requiredRun(checks: CheckRun[], name: string, headSha: string): CheckRun | undefined {
  return checks
    .filter((c) => c.name === name && c.head_sha === headSha && c.app?.slug === TRUSTED_CHECK_APP)
    .sort((a, b) => b.id - a.id)[0];
}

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
 *   0. human  — the PR comes from a fork: out of the factory's scope
 *   1. wait   — evidence for the head commit is not complete yet (checks running, review missing or stale)
 *   2. fix    — a required check failed or a blocking finding is open: back to the agent
 *   3. human  — the review was skipped or failed, a protected path changed, or not every changed file could be seen
 *   4. eligible — every gate passed; a person still merges
 *
 * A required check only counts when GitHub Actions ran it on the exact head commit.
 */
export function assessReadiness(input: ReadinessInput, policy: GatePolicy): Readiness {
  const { required_checks, require_review_of_head, block_on } = policy.pull_request;
  const open = input.findings.filter((f) => f.status === "open");
  const flagged = open.filter((f) => !block_on.includes(f.severity));
  if (input.fork) return { route: "human", reasons: [FORK_REASON], flagged };

  const waiting: string[] = [];
  for (const name of required_checks) {
    const run = requiredRun(input.checks, name, input.headSha);
    if (!run) waiting.push(`required check "${name}" has not run on ${short(input.headSha)}`);
    else if (run.status !== "completed") waiting.push(`required check "${name}" is ${run.status.replace("_", " ")}`);
  }
  const { review } = input;
  if (review.inProgress) waiting.push("Qodo review is in progress");
  else if (review.failed || review.skipped) {
    // No review is coming for this head; a person takes it from here (below).
  } else if (review.reviewedSha === null) waiting.push("no completed Qodo review yet");
  else if (require_review_of_head && review.reviewedSha !== input.headSha) {
    waiting.push(`Qodo review covers ${short(review.reviewedSha)}, head is ${short(input.headSha)}`);
  }
  if (waiting.length) return { route: "wait", reasons: waiting, flagged };

  const fix: string[] = [];
  for (const name of required_checks) {
    const run = requiredRun(input.checks, name, input.headSha)!;
    if (run.conclusion !== "success") fix.push(`required check "${name}" concluded ${run.conclusion}`);
  }
  const blocking = open.filter((f) => block_on.includes(f.severity));
  for (const f of blocking) fix.push(`open ${f.severity} finding: ${f.title}`);
  if (fix.length) return { route: "fix", reasons: fix, flagged };

  const human: string[] = [];
  if (review.skipped) human.push("Qodo skipped the review, so there is no review evidence for this head");
  if (review.failed) human.push(`Qodo's review of ${short(input.headSha)} failed, so there is no review evidence; a person re-runs it or reviews`);
  if (input.changedFiles.length < input.changedFileCount) {
    human.push(
      `the PR changes ${input.changedFileCount} files but only ${input.changedFiles.length} could be listed, so protected paths cannot be ruled out`,
    );
  }
  const protectedHits = input.changedFiles.filter((p) => matchesProtected(p, policy.protected_paths));
  for (const p of protectedHits) human.push(`protected path changed: ${p}`);
  if (human.length) return { route: "human", reasons: human, flagged };

  return {
    route: "eligible",
    reasons: [`checks passed and Qodo reviewed ${short(input.headSha)} with no blocking findings`],
    flagged,
  };
}
