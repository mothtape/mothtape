import { json, must, run } from "./sh";
import type { CheckRun } from "./types";

/** owner/name of the repository the factory works on. */
export function repo(): string {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  return must("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"]).trim();
}

export type Issue = {
  number: number;
  title: string;
  body: string;
  url: string;
  state: "OPEN" | "CLOSED";
  labels: { name: string }[];
  createdAt: string;
};

export const LABELS = {
  ready: "ready-for-agent",
  working: "agent-working",
  needsHelp: "agent-needs-help",
  prOpen: "agent-pr-open",
} as const;

/**
 * Every item of a paginated REST list. `--slurp` wraps the pages in one JSON array, so the
 * output stays parseable however many pages there are (without it gh prints one document
 * per page, back to back).
 */
function paginated<Page>(path: string): Page[] {
  return json<Page[]>(must("gh", ["api", path, "--paginate", "--slurp"]));
}

/**
 * All open ready tickets, oldest first. `gh issue list` returns the newest first and stops at
 * --limit, so the limit is far above any real backlog: the oldest ticket must be in the list.
 */
export const READY_LIMIT = 1000;

export function listReadyIssues(): Issue[] {
  return json<Issue[]>(
    must("gh", [
      "issue", "list", "--repo", repo(), "--state", "open", "--label", LABELS.ready,
      "--json", "number,title,body,url,state,labels,createdAt", "--limit", String(READY_LIMIT),
    ]),
  ).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function getIssue(n: number): Issue {
  return json<Issue>(
    must("gh", ["issue", "view", String(n), "--repo", repo(), "--json", "number,title,body,url,state,labels,createdAt"]),
  );
}

export type IssueEvent = { event: string; created_at?: string; label?: { name: string }; actor?: { login: string } | null };

/**
 * Who put `label` on the issue as it stands now: the actor of the label's latest event when
 * that event added it. Null when the label was never added or its latest event removed it,
 * so an old `labeled` event cannot authorize a ticket after the label came off.
 */
export function currentLabeler(events: IssueEvent[], label: string): string | null {
  const last = events
    .filter((e) => (e.event === "labeled" || e.event === "unlabeled") && e.label?.name === label)
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))
    .at(-1);
  return last?.event === "labeled" ? (last.actor?.login ?? null) : null;
}

/** Login of whoever added `label` that is on the issue now, from the issue timeline. */
export function labeledBy(n: number, label: string): string | null {
  return currentLabeler(paginated<IssueEvent[]>(`repos/${repo()}/issues/${n}/events?per_page=100`).flat(), label);
}

/** True when `login` can push to the repository (admin, maintain or write). */
export function canWrite(login: string): boolean {
  const r = run("gh", ["api", `repos/${repo()}/collaborators/${login}/permission`, "-q", ".permission"]);
  return r.code === 0 && ["admin", "maintain", "write"].includes(r.stdout.trim());
}

export function editLabels(n: number, add: string[], remove: string[] = []): void {
  const args = ["issue", "edit", String(n), "--repo", repo()];
  for (const l of add) args.push("--add-label", l);
  for (const l of remove) args.push("--remove-label", l);
  must("gh", args);
}

export function comment(n: number, body: string): void {
  must("gh", ["issue", "comment", String(n), "--repo", repo(), "--body", body]);
}

export type PullRequest = {
  number: number;
  url: string;
  headRefName: string;
  headRefOid: string;
  /** The head branch lives in a fork, not in this repository. */
  isCrossRepository: boolean;
  title: string;
  body: string;
  labels: { name: string }[];
  /** Number of files the PR changes (the file list itself comes from pullFiles). */
  changedFiles: number;
  isDraft: boolean;
  state: "OPEN" | "CLOSED" | "MERGED";
};

const PR_FIELDS = "number,url,headRefName,headRefOid,isCrossRepository,title,body,labels,changedFiles,isDraft,state";

export function getPull(n: number): PullRequest {
  return json<PullRequest>(must("gh", ["pr", "view", String(n), "--repo", repo(), "--json", PR_FIELDS]));
}

/** One of the issues a PR closes on merge, as `gh pr view --json closingIssuesReferences` lists it. */
export type ClosingRef = {
  number: number;
  url?: string;
  repository?: { name: string; owner: { login: string } } | null;
};

/** The issue numbers in `repoSlug` among a PR's closing references, in order, without repeats. */
export function closingIssueNumbers(refs: ClosingRef[], repoSlug: string): number[] {
  const slug = repoSlug.toLowerCase();
  const here = (r: ClosingRef) =>
    r.repository
      ? `${r.repository.owner.login}/${r.repository.name}`.toLowerCase() === slug
      : (r.url ?? "").toLowerCase().endsWith(`/${slug}/issues/${r.number}`);
  return [...new Set(refs.filter(here).map((r) => r.number))];
}

/**
 * The tickets a PR closes: the issues in this repository that GitHub itself will close when the
 * PR merges (a closing keyword in the description or an issue linked in the sidebar). This is
 * GitHub's own reading, not the first keyword a pattern finds in the description: every ticket
 * the merge closes is listed, and another repository's issue never stands in for one.
 * Throws when GitHub cannot be asked.
 */
export function closingIssues(n: number): number[] {
  const slug = repo();
  const pr = json<{ closingIssuesReferences?: ClosingRef[] | null }>(
    must("gh", ["pr", "view", String(n), "--repo", slug, "--json", "closingIssuesReferences"]),
  );
  return closingIssueNumbers(pr.closingIssuesReferences ?? [], slug);
}

export function openPullsWithLabel(label: string): PullRequest[] {
  return json<PullRequest[]>(
    must("gh", ["pr", "list", "--repo", repo(), "--state", "open", "--label", label, "--json", PR_FIELDS]),
  );
}

/**
 * Every path a PR changes. `gh pr view --json files` stops at 100 files; the REST listing
 * pages through up to 3000. Compare with PullRequest.changedFiles to see whether any is missing.
 */
export function pullFiles(n: number): string[] {
  return paginated<{ filename: string }[]>(`repos/${repo()}/pulls/${n}/files?per_page=100`)
    .flat()
    .map((f) => f.filename);
}

export function createPull(opts: { branch: string; title: string; body: string; labels: string[] }): string {
  const args = ["pr", "create", "--repo", repo(), "--head", opts.branch, "--base", "main", "--title", opts.title, "--body", opts.body];
  for (const l of opts.labels) args.push("--label", l);
  return must("gh", args).trim();
}

/**
 * Every check run on the commit, from every app, re-runs included. Readiness picks the
 * ones it trusts (GitHub Actions, this exact commit) and the latest of each.
 */
export function checkRuns(sha: string): CheckRun[] {
  return paginated<{ check_runs: CheckRun[] }>(`repos/${repo()}/commits/${sha}/check-runs?per_page=100`).flatMap(
    (page) => page.check_runs,
  );
}

export type IssueComment = { id: number; body: string; user: { login: string }; created_at: string; updated_at: string };

export function issueComments(n: number): IssueComment[] {
  return paginated<IssueComment[]>(`repos/${repo()}/issues/${n}/comments?per_page=100`).flat();
}

/** Creates or updates the single factory comment on an issue or PR, found by a hidden marker. */
export function upsertComment(n: number, marker: string, body: string): void {
  const tagged = `${body}\n\n<!-- ${marker} -->`;
  const existing = issueComments(n).find((c) => c.body.includes(`<!-- ${marker} -->`));
  if (existing) {
    must("gh", ["api", "--method", "PATCH", `repos/${repo()}/issues/comments/${existing.id}`, "-f", `body=${tagged}`]);
  } else {
    comment(n, tagged);
  }
}

export function setStatus(sha: string, state: "success" | "failure" | "pending" | "error", context: string, description: string, url?: string): void {
  const args = [
    "api", "--method", "POST", `repos/${repo()}/statuses/${sha}`,
    "-f", `state=${state}`, "-f", `context=${context}`, "-f", `description=${description.slice(0, 140)}`,
  ];
  if (url) args.push("-f", `target_url=${url}`);
  must("gh", args);
}
