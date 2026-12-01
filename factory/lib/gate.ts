import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import type { Finding, GatePolicy, Triage } from "./types";

export const GATE_FILE = resolve(import.meta.dirname, "..", "gate.yml");

export function loadPolicy(file = GATE_FILE): GatePolicy {
  const policy = parse(readFileSync(file, "utf8")) as GatePolicy;
  if (policy?.version !== 1) throw new Error(`${file}: unsupported gate version`);
  return policy;
}

export type LocalGateStatus = "pass" | "fix" | "needs-human" | "stalled" | "exhausted";

export type LocalGateResult = {
  status: LocalGateStatus;
  /** Valid findings at a must-fix severity that are still open. */
  mustFix: Finding[];
  /** Findings at a flag severity, reported to the maintainer, never blocking. */
  flagged: Finding[];
  /** Blocking-severity findings the agent disproved; each carries its evidence in the triage. */
  disputed: Finding[];
  /** Findings that need a product decision from a person. */
  forHuman: Finding[];
};

/**
 * Identifies the same finding across review rounds. Qodo gives a re-raised finding a fresh
 * id on every review, and its line moves as the code changes, so neither can be used.
 */
export const findingKey = (f: Finding) => `${f.kind}|${f.file ?? ""}|${f.title.toLowerCase()}`;

/**
 * Applies the definition of done to one round of local review.
 *
 * @param round 1-based round number of this review.
 * @param history findingKey()s of the blocking findings of each previous round, oldest first.
 */
export function evaluateLocalGate(
  findings: Finding[],
  triage: Triage[],
  round: number,
  history: string[][],
  policy: GatePolicy,
): LocalGateResult {
  const { must_fix, flag, max_rounds, stall_rounds } = policy.local_review;
  const open = findings.filter((x) => x.status === "open");
  const verdictOf = (id: string) => triage.find((t) => t.id === id)?.verdict ?? "valid";

  // Only blocking severities can stop or hold the run; low findings are listed, whatever the verdict.
  const blockingSeverity = open.filter((x) => must_fix.includes(x.severity));
  const forHuman = blockingSeverity.filter((x) => verdictOf(x.id) === "needs-human");
  const disputed = blockingSeverity.filter((x) => verdictOf(x.id) === "invalid");
  const mustFix = blockingSeverity.filter((x) => verdictOf(x.id) === "valid");
  const flagged = open.filter((x) => flag.includes(x.severity));

  const result = { mustFix, flagged, disputed, forHuman };
  if (forHuman.length) return { status: "needs-human", ...result };
  if (!mustFix.length) return { status: "pass", ...result };

  const keys = mustFix.map(findingKey).sort().join("\n");
  const recent = history.slice(-(stall_rounds - 1)).map((r) => [...r].sort().join("\n"));
  if (recent.length === stall_rounds - 1 && recent.every((r) => r === keys)) {
    return { status: "stalled", ...result };
  }
  if (round >= max_rounds) return { status: "exhausted", ...result };
  return { status: "fix", ...result };
}

/**
 * Checks the agent's acceptance-criteria report against the ticket. Returns why the work is
 * not shown to be done, or nothing when every criterion is reported and met.
 */
export function criteriaProblems(ticket: string[], reported: { criterion: string; met: boolean }[]): string[] {
  const problems: string[] = [];
  if (reported.length < ticket.length) {
    problems.push(`the ticket has ${ticket.length} acceptance criteria, the agent reported on ${reported.length}`);
  }
  for (const c of reported) if (!c.met) problems.push(`not met: ${c.criterion}`);
  return problems;
}

/** What the Review Resolver does with each open PR finding after the agent's triage. */
export type Resolution = {
  /** Valid blocking findings: the agent fixed them, Qodo is told they are implemented. */
  fixed: Finding[];
  /** Findings the agent disproved: dismissed in Qodo with the evidence. */
  dismissed: { finding: Finding; triage: Triage }[];
  /** Blocking findings that need a product decision. */
  forHuman: Finding[];
  /** Blocking findings the agent returned no verdict for: nobody has handled them. */
  untriaged: Finding[];
  /** Non-blocking (low) findings: never fixed, never block, left open for the maintainer. */
  flagged: Finding[];
};

export function planResolution(open: Finding[], triage: Triage[], policy: GatePolicy): Resolution {
  const { block_on } = policy.pull_request;
  const r: Resolution = { fixed: [], dismissed: [], forHuman: [], untriaged: [], flagged: [] };
  for (const finding of open) {
    const t = triage.find((x) => x.id === finding.id);
    if (t?.verdict === "invalid") r.dismissed.push({ finding, triage: t });
    else if (!block_on.includes(finding.severity)) r.flagged.push(finding);
    else if (!t) r.untriaged.push(finding);
    else if (t.verdict === "needs-human") r.forHuman.push(finding);
    else r.fixed.push(finding);
  }
  return r;
}
