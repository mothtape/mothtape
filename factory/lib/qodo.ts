import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { withoutGitHubTokens } from "./credentials";
import { run } from "./sh";
import type { Finding, FindingKind, ReviewState, Severity } from "./types";

/**
 * How to start the Qodo CLI: QODO_BIN if set (a .js/.mjs file runs with node), else the installed single-file CLI
 * (~/.qodo/bin/qodo.mjs, run with node so it works the same on Windows and Linux),
 * else `qodo` on PATH.
 */
function qodoCommand(): [string, string[]] {
  const bin = process.env.QODO_BIN;
  if (bin) return /\.m?js$/.test(bin) ? [process.execPath, [bin]] : [bin, []];
  const mjs = join(homedir(), ".qodo", "bin", "qodo.mjs");
  if (existsSync(mjs)) return [process.execPath, [mjs]];
  return ["qodo", []];
}

const PRIORITY: Severity[] = ["high", "medium", "low"];

/** Qodo labels severity three ways depending on the surface; all map to high/medium/low. */
export function toSeverity(raw: unknown, fallback: Severity = "high"): Severity {
  const s = String(raw ?? "").toLowerCase();
  // P0/P1/P2 first: "p2" contains "2", which the digit fallback below would read as medium.
  const p = /\bp([0-2])\b/.exec(s);
  if (p) return PRIORITY[Number(p[1])]!;
  if (["high", "critical", "action_required", "required", "p0", "3"].some((k) => s.includes(k))) return "high";
  if (["medium", "warning", "remediation_recommended", "recommended", "p1", "2"].some((k) => s.includes(k))) return "medium";
  if (["low", "informational", "optional", "p2", "1"].some((k) => s.includes(k))) return "low";
  return fallback;
}

export function toKind(raw: unknown): FindingKind {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("bug")) return "bug";
  if (s.includes("rule") || s.includes("compliance")) return "rule";
  if (s.includes("requirement") || s.includes("ticket") || s.includes("spec")) return "requirement";
  return "other";
}

type Raw = Record<string, unknown>;

/**
 * Qodo's attribution_status says whether a finding still needs attention.
 * OPEN: pending, partial_implementation, not_implemented, focus_areas_edited.
 * CLOSED: full_implementation, dismissed, detected_after_merge, outdated.
 * (action_level is the severity, not the state.)
 */
const OPEN_STATES = new Set(["pending", "partial_implementation", "not_implemented", "focus_areas_edited", "open"]);

export function toStatus(raw: unknown): Finding["status"] {
  const s = String(raw ?? "pending").toLowerCase();
  if (OPEN_STATES.has(s)) return "open";
  if (s.includes("dismiss")) return "dismissed";
  if (s.includes("outdated") || s.includes("after_merge")) return "outdated";
  if (s.includes("implement") || s.includes("resolv")) return "resolved";
  return "open";
}

/** Qodo's finding type: explicit when present, otherwise inferred from what the finding cites. */
function kindOf(o: Raw): FindingKind {
  const explicit = o.finding_type ?? o.type ?? o.kind;
  if (explicit) return toKind(explicit);
  const citations = ((o.evidence as Raw | undefined)?.citations ?? []) as Raw[];
  const sources = citations.map((c) => `${c.source_type ?? ""}`).join(" ").toLowerCase();
  if (/rule|standard|best_practice|agents_md/.test(sources)) return "rule";
  if (/ticket|issue|spec|requirement/.test(sources)) return "requirement";
  return "bug";
}

/** Walks any Qodo JSON payload and returns the objects that look like findings. */
function collect(node: unknown, out: Raw[] = []): Raw[] {
  if (Array.isArray(node)) for (const x of node) collect(x, out);
  else if (node && typeof node === "object") {
    const o = node as Raw;
    const hasSeverity = "action_level" in o || "severity" in o || "level" in o || "tier" in o;
    const hasText = "title" in o || "summary" in o || "description" in o || "message" in o;
    if (hasSeverity && hasText) out.push(o);
    else for (const v of Object.values(o)) collect(v, out);
  }
  return out;
}

export function normalizeFindings(payload: unknown, unknownSeverity: Severity = "high"): Finding[] {
  return collect(payload).map((o, i) => {
    const loc = (o.location ?? o.code_reference ?? o.file_reference ?? {}) as Raw;
    return {
      id: String(o.id ?? o.finding_id ?? o.uuid ?? `f${i + 1}`),
      title: String(o.title ?? o.summary ?? o.message ?? o.description ?? "untitled finding").slice(0, 300),
      severity: toSeverity(o.action_level ?? o.severity ?? o.level ?? o.tier, unknownSeverity),
      kind: kindOf(o),
      file: (o.file ?? o.path ?? loc.file_path ?? loc.file ?? loc.path) as string | undefined,
      line: Number(o.line ?? o.start_line ?? loc.start_line ?? loc.line) || undefined,
      status: toStatus(o.attribution_status ?? o.status ?? o.state),
    } satisfies Finding;
  });
}

export type ReviewSession = { reviewedSha: string | null; complete: boolean; status: string | null };

/** The PR review Qodo's findings belong to: which commit it covered and whether it finished. */
export function reviewSessionOf(payload: unknown): ReviewSession {
  const session = (payload as Raw | null)?.review_session as Raw | null | undefined;
  if (!session) return { reviewedSha: null, complete: false, status: null };
  return {
    reviewedSha: typeof session.commit_sha === "string" ? session.commit_sha : null,
    complete: session.review_complete === true,
    status: typeof session.status === "string" ? session.status : null,
  };
}

const FAILED = /fail|error|cancel|abort|timed?[_ ]?out/i;
const RUNNING = /run|progress|queue|pending|start/i;

/**
 * What readiness needs to know about Qodo's review of `headSha`.
 *
 * @param progressComment Qodo has a "review in progress" comment on the PR.
 */
export function reviewStateOf(session: ReviewSession, headSha: string, progressComment: boolean): ReviewState {
  const status = session.status ?? "";
  // A failed or cancelled review of the head (or of an unknown commit) will not finish by itself.
  const failed =
    !session.complete && FAILED.test(status) && (session.reviewedSha === null || session.reviewedSha === headSha);
  return {
    reviewedSha: session.complete ? session.reviewedSha : null,
    skipped: status === "skipped",
    failed,
    // A finished review of the head settles it; a progress comment only matters while the
    // stored session is unfinished or covers an older commit. A leftover progress comment
    // does not outlive a failed review.
    inProgress: session.complete
      ? session.reviewedSha !== headSha && progressComment
      : !failed && (RUNNING.test(status) || progressComment),
  };
}

export type QodoCall = { ok: boolean; raw: unknown; stderr: string };

/**
 * Runs the Qodo CLI without any GitHub token (it never reads one; it authenticates with
 * QODO_API_KEY, which the agent has anyway). The CLI runs git in the agent's checkout, whose
 * config may be the agent's, and the CLI file itself is one the agent's code could replace.
 */
function call(args: string[], cwd: string): QodoCall {
  const [cmd, pre] = qodoCommand();
  const r = run(cmd, [...pre, ...args], { cwd, env: withoutGitHubTokens(process.env), timeout: 20 * 60_000 });
  try {
    return { ok: r.code === 0, raw: JSON.parse(r.stdout), stderr: r.stderr };
  } catch {
    return { ok: false, raw: r.stdout, stderr: r.stderr || `qodo exited ${r.code}` };
  }
}

/** Qodo local review of staged, unstaged and untracked changes against the pushed base. */
export function localReview(cwd: string, opts: { ticketUrl: string; context: object; deep?: boolean }): QodoCall {
  const ctxFile = join(cwd, ".factory-review-context.json");
  writeFileSync(ctxFile, JSON.stringify(opts.context, null, 2));
  const args = ["review", "--json", "--ticket", opts.ticketUrl, "--context-file", ctxFile];
  if (opts.deep) args.push("--deep");
  return call(args, cwd);
}

/** Findings of Qodo's review on a pull request (Review Resolver's source). */
export function prFindings(cwd: string, prUrl: string): QodoCall {
  return call(["read", "pr-review-session", "findings", "--pr-url", prUrl, "--json"], cwd);
}

export type DismissReason = "false_positive" | "intentional" | "deferred" | "rejected";

/**
 * Arguments for closing findings in Qodo. Findings are addressed by their UUIDs, which
 * already belong to one PR review session, so these commands take no PR URL.
 */
export function markImplementedArgs(ids: string[], explanation: string): string[] {
  return ["pr-review-session", "mark-implemented", "--finding-ids", ids.join(","), "--explanation", explanation.slice(0, 2000), "--json"];
}

export function dismissArgs(ids: string[], reason: DismissReason, explanation: string): string[] {
  return ["pr-review-session", "dismiss", "--finding-ids", ids.join(","), "--reason", reason, "--explanation", explanation.slice(0, 2000), "--json"];
}

/** Records in Qodo that findings were fixed in code. */
export function markImplemented(cwd: string, ids: string[], explanation: string): QodoCall {
  return call(markImplementedArgs(ids, explanation), cwd);
}

/** Closes findings without a code change, with the reason and the evidence shown to reviewers. */
export function dismiss(cwd: string, ids: string[], explanation: string, reason: DismissReason = "false_positive"): QodoCall {
  return call(dismissArgs(ids, reason, explanation), cwd);
}

/** The Qodo review standards relevant to a ticket (Get Rules). */
export function standardsFor(cwd: string, repoSlug: string, title: string, body: string): QodoCall {
  const query = `Name: ${title}\nContent: ${body.slice(0, 3000)}`;
  const scope = `/${repoSlug}/`;
  const named = call(["read", "rules", "search", "--query", query, "--top-k", "20", "--scopes", scope, "--json"], cwd);
  if (named.ok || !/unknown option/i.test(named.stderr)) return named;
  // On the first cloud run a freshly installed CLI rejected the named flags
  // ("unknown option '--query'") although the tool exists. `--args` is the CLI's
  // schema-free form of the same call, so try it once before calling the lookup failed.
  const viaArgs = call(["read", "rules", "search", "--args", JSON.stringify({ query, top_k: 20, scopes: [scope] }), "--json"], cwd);
  return viaArgs.ok ? viaArgs : { ...viaArgs, stderr: `${named.stderr.trim()} | retried with --args: ${viaArgs.stderr.trim()}` };
}

/** The Agentic Toolbox skills the factory's agents use. */
export const QODO_SKILLS = ["qodo-codebase-wisdom", "qodo-review", "qodo-review-resolver", "qodo-get-rules"];

export type SkillFailure = { name: string; reason: string };

/** The last meaningful line of CLI output: no colour codes, box-drawing marks, blank or `trace <id>` lines. */
export function lastLine(text: string): string {
  const lines = text
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s│●■◆▲]+/u, "").trim())
    .filter((l) => l && !/^trace [0-9a-f]+$/i.test(l));
  return lines.at(-1) ?? "";
}

/**
 * Installs the Qodo skills into a checkout for Claude Code (project scope, so they travel
 * with the worktree and never touch a person's global setup). A skill counts as installed
 * when the installer exits 0 and its SKILL.md is on disk afterwards, whatever the installer
 * printed: on the first cloud run the old check (matching words like "not available" in the
 * output) called all four missing. The exit code still counts: a checkout reused by
 * --in-place keeps the SKILL.md of an earlier run, which must not hide a failed install.
 * Each failure carries the installer's last line, so the run record says why.
 */
export function installQodoSkills(cwd: string): SkillFailure[] {
  const [cmd, pre] = qodoCommand();
  const failed: SkillFailure[] = [];
  for (const name of QODO_SKILLS) {
    const r = run(cmd, [...pre, "skills", "install", name, "--project", "--agent", "claude-code", "--yes"], { cwd, timeout: 5 * 60_000 });
    if (r.code === 0 && existsSync(join(cwd, ".claude", "skills", name, "SKILL.md"))) continue;
    failed.push({ name, reason: lastLine(r.stderr) || lastLine(r.stdout) || `exit ${r.code}` });
  }
  return failed;
}

