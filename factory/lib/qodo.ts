import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { run } from "./sh";
import type { Finding, FindingKind, Severity } from "./types";

/**
 * How to start the Qodo CLI: QODO_BIN if set, else the installed single-file CLI
 * (~/.qodo/bin/qodo.mjs, run with node so it works the same on Windows and Linux),
 * else `qodo` on PATH.
 */
function qodoCommand(): [string, string[]] {
  if (process.env.QODO_BIN) return [process.env.QODO_BIN, []];
  const mjs = join(homedir(), ".qodo", "bin", "qodo.mjs");
  if (existsSync(mjs)) return [process.execPath, [mjs]];
  return ["qodo", []];
}

/** Qodo labels severity three ways depending on the surface; all map to high/medium/low. */
export function toSeverity(raw: unknown, fallback: Severity = "high"): Severity {
  const s = String(raw ?? "").toLowerCase();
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

/** The PR review Qodo's findings belong to: which commit it covered and whether it finished. */
export function reviewSessionOf(payload: unknown): { reviewedSha: string | null; complete: boolean; status: string | null } {
  const session = (payload as Raw | null)?.review_session as Raw | null | undefined;
  if (!session) return { reviewedSha: null, complete: false, status: null };
  return {
    reviewedSha: typeof session.commit_sha === "string" ? session.commit_sha : null,
    complete: session.review_complete === true,
    status: typeof session.status === "string" ? session.status : null,
  };
}

export type QodoCall = { ok: boolean; raw: unknown; stderr: string };

function call(args: string[], cwd: string): QodoCall {
  const [cmd, pre] = qodoCommand();
  const r = run(cmd, [...pre, ...args], { cwd, timeout: 20 * 60_000 });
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

export function markImplemented(cwd: string, prUrl: string, ids: string[], explanation: string): QodoCall {
  return call(
    ["pr-review-session", "mark-implemented", "--pr-url", prUrl, "--finding-ids", ids.join(","), "--explanation", explanation, "--json"],
    cwd,
  );
}

export function dismiss(cwd: string, prUrl: string, ids: string[], explanation: string): QodoCall {
  return call(
    ["pr-review-session", "dismiss", "--pr-url", prUrl, "--finding-ids", ids.join(","), "--reason", "intentional", "--explanation", explanation, "--json"],
    cwd,
  );
}

/** The Qodo review standards relevant to a ticket (Get Rules). */
export function standardsFor(cwd: string, repoSlug: string, title: string, body: string): QodoCall {
  const query = `Name: ${title}\nContent: ${body.slice(0, 3000)}`;
  return call(["read", "rules", "search", "--query", query, "--top-k", "20", "--scopes", `/${repoSlug}/`, "--json"], cwd);
}
