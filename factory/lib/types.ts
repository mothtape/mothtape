export type Severity = "high" | "medium" | "low";

export type FindingKind = "bug" | "rule" | "requirement" | "other";

/** A review finding, normalized from Qodo's local review or PR review output. */
export type Finding = {
  id: string;
  title: string;
  severity: Severity;
  kind: FindingKind;
  file?: string;
  line?: number;
  status: "open" | "resolved" | "dismissed" | "outdated";
};

/** The agent's call on a finding after checking it against the code and the ticket. */
export type Triage = {
  id: string;
  verdict: "valid" | "invalid" | "needs-human";
  evidence: string;
};

export type GatePolicy = {
  version: 1;
  local_review: {
    must_fix: Severity[];
    flag: Severity[];
    unknown_severity_as: Severity;
    max_rounds: number;
    stall_rounds: number;
  };
  pull_request: {
    required_checks: string[];
    require_review_of_head: boolean;
    block_on: Severity[];
  };
  protected_paths: string[];
};

/** A check run as the GitHub REST API returns it (the fields the gate reads). */
export type CheckRun = {
  id: number;
  name: string;
  /** Commit the check ran on. */
  head_sha: string;
  /** The GitHub App that produced the check; GitHub Actions is `github-actions`. */
  app: { slug: string } | null;
  status: "queued" | "in_progress" | "completed";
  conclusion: "success" | "failure" | "cancelled" | "skipped" | "neutral" | "timed_out" | "action_required" | null;
  /** For GitHub Actions: https://github.com/<owner>/<repo>/actions/runs/<run>/job/<job>. */
  details_url?: string | null;
};

export type ReviewState = {
  /** Commit the latest completed Qodo review covered, or null if there is none. */
  reviewedSha: string | null;
  /** Qodo posted a review but skipped it (tiny PR, unsupported files). */
  skipped: boolean;
  /** Qodo's review of the head failed or was cancelled, so no review is coming without a person. */
  failed: boolean;
  /** A review is currently running. */
  inProgress: boolean;
};
