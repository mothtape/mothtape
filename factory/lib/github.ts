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

export function listReadyIssues(): Issue[] {
  return json<Issue[]>(
    must("gh", [
      "issue", "list", "--repo", repo(), "--state", "open", "--label", LABELS.ready,
      "--json", "number,title,body,url,state,labels,createdAt", "--limit", "50",
    ]),
  ).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function getIssue(n: number): Issue {
  return json<Issue>(
    must("gh", ["issue", "view", String(n), "--repo", repo(), "--json", "number,title,body,url,state,labels,createdAt"]),
  );
}

/** Login of whoever most recently added `label` to the issue, from the issue timeline. */
export function labeledBy(n: number, label: string): string | null {
  const events = json<{ event: string; label?: { name: string }; actor?: { login: string } }[]>(
    must("gh", ["api", `repos/${repo()}/issues/${n}/events`, "--paginate"]),
  );
  const hit = events.filter((e) => e.event === "labeled" && e.label?.name === label).at(-1);
  return hit?.actor?.login ?? null;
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
  title: string;
  body: string;
  labels: { name: string }[];
  files: { path: string }[];
  isDraft: boolean;
  state: "OPEN" | "CLOSED" | "MERGED";
};

export function getPull(n: number): PullRequest {
  return json<PullRequest>(
    must("gh", [
      "pr", "view", String(n), "--repo", repo(),
      "--json", "number,url,headRefName,headRefOid,title,body,labels,files,isDraft,state",
    ]),
  );
}

export function openPullsWithLabel(label: string): PullRequest[] {
  return json<PullRequest[]>(
    must("gh", [
      "pr", "list", "--repo", repo(), "--state", "open", "--label", label,
      "--json", "number,url,headRefName,headRefOid,title,body,labels,files,isDraft,state",
    ]),
  );
}

export function createPull(opts: { branch: string; title: string; body: string; labels: string[] }): string {
  const args = ["pr", "create", "--repo", repo(), "--head", opts.branch, "--base", "main", "--title", opts.title, "--body", opts.body];
  for (const l of opts.labels) args.push("--label", l);
  return must("gh", args).trim();
}

export function checkRuns(sha: string): CheckRun[] {
  const out = json<{ check_runs: CheckRun[] }>(
    must("gh", ["api", `repos/${repo()}/commits/${sha}/check-runs?per_page=100`]),
  );
  // Keep the latest run per check name (re-runs create new entries).
  const latest = new Map<string, CheckRun>();
  for (const c of out.check_runs) if (!latest.has(c.name)) latest.set(c.name, c);
  return [...latest.values()];
}

export type IssueComment = { id: number; body: string; user: { login: string }; created_at: string; updated_at: string };

export function issueComments(n: number): IssueComment[] {
  return json<IssueComment[]>(must("gh", ["api", `repos/${repo()}/issues/${n}/comments?per_page=100`, "--paginate"]));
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
