import { describe, expect, it } from "vitest";
import { evaluateLocalGate, loadPolicy } from "../../factory/lib/gate";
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
    const r = evaluateLocalGate([f("a", "high")], [valid("a")], 2, [["a"]], policy);
    expect(r.status).toBe("stalled");
  });

  it("reports exhaustion after max_rounds", () => {
    const r = evaluateLocalGate([f("b", "high")], [valid("b")], 3, [["a"], ["c"]], policy);
    expect(r.status).toBe("exhausted");
  });

  it("ignores resolved and dismissed findings", () => {
    const done: Finding = { ...f("a", "high"), status: "resolved" };
    expect(evaluateLocalGate([done], [], 1, [], policy).status).toBe("pass");
  });
});
