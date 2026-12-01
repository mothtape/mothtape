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
 * Applies the definition of done to one round of local review.
 *
 * @param round 1-based round number of this review.
 * @param history ids of the blocking findings of each previous round, oldest first.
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

  const blockingSeverity = open.filter((x) => must_fix.includes(x.severity));
  const forHuman = open.filter((x) => verdictOf(x.id) === "needs-human");
  const disputed = blockingSeverity.filter((x) => verdictOf(x.id) === "invalid");
  const mustFix = blockingSeverity.filter((x) => verdictOf(x.id) === "valid");
  const flagged = open.filter((x) => flag.includes(x.severity));

  const result = { mustFix, flagged, disputed, forHuman };
  if (forHuman.length) return { status: "needs-human", ...result };
  if (!mustFix.length) return { status: "pass", ...result };

  const ids = mustFix.map((x) => x.id).sort();
  const recent = history.slice(-(stall_rounds - 1)).map((r) => [...r].sort().join(","));
  if (recent.length === stall_rounds - 1 && recent.every((r) => r === ids.join(","))) {
    return { status: "stalled", ...result };
  }
  if (round >= max_rounds) return { status: "exhausted", ...result };
  return { status: "fix", ...result };
}
