import { describe, expect, it } from "vitest";
import { criteriaProblems, evaluateLocalGate, findingKey, loadPolicy, planResolution } from "../../factory/lib/gate";
import type { Finding, Triage } from "../../factory/lib/types";

const policy = loadPolicy();

const f = (id: string, severity: Finding["severity"], kind: Finding["kind"] = "bug"): Finding => ({
  id,
  title: `finding ${id}`,
  severity,
  kind,
  status: "open",
});
const valid = (id: string): Triage => ({ id, verdict: "valid", evidence: "reproduced" });
const invalid = (id: string): Triage => ({ id, verdict: "invalid", evidence: "handled in caller, see test" });

describe("loadPolicy", () => {
  it("reads factory/gate.yml", () => {
    expect(policy.local_review.must_fix).toEqual(["high", "medium"]);
    expect(policy.local_review.max_rounds).toBe(3);
    expect(policy.protected_paths).toContain("puzzles/*/answer.json");
  });
});

describe("evaluateLocalGate", () => {
  it("passes when there are no findings", () => {
    expect(evaluateLocalGate([], [], 1, [], policy)).toMatchObject({ status: "pass", mustFix: [], flagged: [] });
  });

  it("asks for a fix when a valid medium finding is open", () => {
    const r = evaluateLocalGate([f("a", "medium")], [valid("a")], 1, [], policy);
    expect(r.status).toBe("fix");
    expect(r.mustFix.map((x) => x.id)).toEqual(["a"]);
  });

  it("does not block on a finding the agent disproved with evidence", () => {
    const r = evaluateLocalGate([f("a", "high")], [invalid("a")], 1, [], policy);
    expect(r.status).toBe("pass");
    expect(r.disputed.map((x) => x.id)).toEqual(["a"]);
  });

  it("treats an untriaged blocking finding as valid", () => {
    expect(evaluateLocalGate([f("a", "high")], [], 1, [], policy).status).toBe("fix");
  });

  it("flags low findings without blocking", () => {
    const r = evaluateLocalGate([f("a", "low", "rule")], [valid("a")], 1, [], policy);
    expect(r.status).toBe("pass");
    expect(r.flagged.map((x) => x.id)).toEqual(["a"]);
  });

  it("stops for a human when a finding needs a product decision", () => {
    const r = evaluateLocalGate([f("a", "medium")], [{ id: "a", verdict: "needs-human", evidence: "ticket is ambiguous" }], 1, [], policy);
    expect(r.status).toBe("needs-human");
  });

  it("reports a stall when the same blocking findings survive two rounds", () => {
    const r = evaluateLocalGate([f("a", "high")], [valid("a")], 2, [[findingKey(f("a", "high"))]], policy);
    expect(r.status).toBe("stalled");
  });

  it("recognises a stall even though Qodo gives the re-raised finding a fresh id", () => {
    const round1: Finding = { ...f("uuid-1", "high"), title: "Guesses are not rate limited", file: "src/app/api/guess/route.ts", line: 23 };
    const round2: Finding = { ...round1, id: "uuid-2", line: 31 };
    const r = evaluateLocalGate([round2], [valid("uuid-2")], 2, [[findingKey(round1)]], policy);
    expect(r.status).toBe("stalled");
  });

  it("reports exhaustion after max_rounds", () => {
    const r = evaluateLocalGate([f("b", "high")], [valid("b")], 3, [[findingKey(f("a", "high"))], [findingKey(f("c", "high"))]], policy);
    expect(r.status).toBe("exhausted");
  });

  it("ignores resolved and dismissed findings", () => {
    const done: Finding = { ...f("a", "high"), status: "resolved" };
    expect(evaluateLocalGate([done], [], 1, [], policy).status).toBe("pass");
  });

  it("never stops for a low finding, even one marked needs-human", () => {
    const r = evaluateLocalGate([f("a", "low")], [{ id: "a", verdict: "needs-human", evidence: "unclear" }], 1, [], policy);
    expect(r.status).toBe("pass");
    expect(r.forHuman).toEqual([]);
    expect(r.flagged.map((x) => x.id)).toEqual(["a"]);
  });
});

describe("criteriaProblems", () => {
  const ticket = ["lists puzzles newest first", "future puzzles never appear"];

  it("passes when every criterion is reported and met", () => {
    expect(criteriaProblems(ticket, ticket.map((criterion) => ({ criterion, met: true })))).toEqual([]);
  });

  it("names a criterion the agent reports as not met", () => {
    const r = criteriaProblems(ticket, [
      { criterion: ticket[0]!, met: true },
      { criterion: ticket[1]!, met: false },
    ]);
    expect(r).toEqual(["not met: future puzzles never appear"]);
  });

  it("flags criteria the agent did not report on", () => {
    expect(criteriaProblems(ticket, [{ criterion: ticket[0]!, met: true }])).toHaveLength(1);
    expect(criteriaProblems(ticket, [])).toHaveLength(1);
  });
});

describe("planResolution", () => {
  const open = [f("fix", "high"), f("wrong", "medium"), f("ask", "medium"), f("silent", "high"), f("minor", "low"), f("minor-bad", "low")];
  const triage: Triage[] = [
    valid("fix"),
    invalid("wrong"),
    { id: "ask", verdict: "needs-human", evidence: "ticket does not say" },
    valid("minor"),
    invalid("minor-bad"),
    valid("not-a-finding"),
  ];
  const r = planResolution(open, triage, policy);
  const ids = (fs: Finding[]) => fs.map((x) => x.id);

  it("marks only valid blocking findings as fixed", () => {
    expect(ids(r.fixed)).toEqual(["fix"]);
  });

  it("dismisses what the agent disproved", () => {
    expect(r.dismissed.map((d) => d.finding.id)).toEqual(["wrong", "minor-bad"]);
  });

  it("surfaces a blocking finding the agent skipped instead of dropping it", () => {
    expect(ids(r.untriaged)).toEqual(["silent"]);
  });

  it("leaves low findings open for the maintainer, never marked fixed and never stopping the run", () => {
    expect(ids(r.flagged)).toEqual(["minor"]);
    expect(ids(r.forHuman)).toEqual(["ask"]);
  });

  it("ignores verdicts for ids that are not open findings", () => {
    expect([...r.fixed, ...r.forHuman, ...r.untriaged, ...r.flagged].some((x) => x.id === "not-a-finding")).toBe(false);
  });
});
