import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "./sh";
import type { Finding, FindingKind, Severity } from "./types";

const QODO = process.env.QODO_BIN ?? "qodo";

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

/** Walks any Qodo JSON payload and returns the objects that look like findings. */
function collect(node: unknown, out: Raw[] = []): Raw[] {
  if (Array.isArray(node)) for (const x of node) collect(x, out);
  else if (node && typeof node === "object") {
    const o = node as Raw;
    const looksLikeFinding =
      ("severity" in o || "level" in o || "tier" in o) && ("title" in o || "summary" in o || "description" in o || "message" in o);
    if (looksLikeFinding) out.push(o);
    else for (const v of Object.values(o)) collect(v, out);
  }
  return out;
}

export function normalizeFindings(payload: unknown, unknownSeverity: Severity = "high"): Finding[] {
  return collect(payload).map((o, i) => {
    const loc = (o.location ?? o.code_reference ?? o.file_reference ?? {}) as Raw;
    const status = String(o.status ?? o.state ?? "open").toLowerCase();
    return {
      id: String(o.id ?? o.finding_id ?? o.uuid ?? `f${i + 1}`),
      title: String(o.title ?? o.summary ?? o.message ?? o.description ?? "untitled finding").slice(0, 300),
      severity: toSeverity(o.severity ?? o.level ?? o.tier, unknownSeverity),
      kind: toKind(o.type ?? o.category ?? o.kind ?? o.finding_type),
      file: (o.file ?? o.path ?? loc.file ?? loc.path) as string | undefined,
      line: Number(o.line ?? o.start_line ?? loc.line ?? loc.start_line) || undefined,
      status: status.includes("resolv") || status.includes("implement")
        ? "resolved"
        : status.includes("dismiss") || status.includes("ignore")
          ? "dismissed"
          : status.includes("outdated")
            ? "outdated"
            : "open",
    } satisfies Finding;
  });
}

export type QodoCall = { ok: boolean; raw: unknown; stderr: string };

function call(args: string[], cwd: string): QodoCall {
  const r = run(QODO, args, { cwd, timeout: 20 * 60_000 });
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
