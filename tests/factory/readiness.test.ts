import { describe, expect, it } from "vitest";
import { loadPolicy } from "../../factory/lib/gate";
import { assessReadiness, matchesProtected, type ReadinessInput } from "../../factory/lib/readiness";
import type { CheckRun, Finding } from "../../factory/lib/types";

const policy = loadPolicy();
const HEAD = "a1b2c3d4e5f6";

const green: CheckRun[] = policy.pull_request.required_checks.map((name) => ({
  name,
  status: "completed",
  conclusion: "success",
}));

const base: ReadinessInput = {
  headSha: HEAD,
  checks: green,
  review: { reviewedSha: HEAD, skipped: false, inProgress: false },
  findings: [],
  changedFiles: ["src/components/GuessBoard.tsx"],
};

const finding = (severity: Finding["severity"], status: Finding["status"] = "open"): Finding => ({
  id: `f-${severity}`,
  title: `${severity} finding`,
  severity,
  kind: "bug",
  status,
});

describe("matchesProtected", () => {
  it("matches single-segment and recursive globs", () => {
    expect(matchesProtected("puzzles/004-invite-expiry/answer.json", policy.protected_paths)).toBe(true);
    expect(matchesProtected("puzzles/004-invite-expiry/puzzle.json", policy.protected_paths)).toBe(false);
    expect(matchesProtected("factory/lib/gate.ts", policy.protected_paths)).toBe(true);
    expect(matchesProtected(".github/workflows/ci.yml", policy.protected_paths)).toBe(true);
    expect(matchesProtected("src/factory/page.tsx", policy.protected_paths)).toBe(false);
  });
});

describe("assessReadiness", () => {
  it("is eligible when checks pass, the head is reviewed and nothing blocks", () => {
    expect(assessReadiness(base, policy)).toMatchObject({ route: "eligible" });
  });

  it("lists low findings for the maintainer but stays eligible", () => {
    const r = assessReadiness({ ...base, findings: [finding("low")] }, policy);
    expect(r.route).toBe("eligible");
    expect(r.flagged).toHaveLength(1);
  });

  it("waits while the latest review covers an older commit (stale review)", () => {
    const r = assessReadiness({ ...base, review: { reviewedSha: "0ld5ha", skipped: false, inProgress: false } }, policy);
    expect(r.route).toBe("wait");
    expect(r.reasons.join(" ")).toMatch(/0ld5ha/);
  });

  it("waits while a review is running or there is none yet", () => {
    expect(assessReadiness({ ...base, review: { reviewedSha: null, skipped: false, inProgress: true } }, policy).route).toBe("wait");
    expect(assessReadiness({ ...base, review: { reviewedSha: null, skipped: false, inProgress: false } }, policy).route).toBe("wait");
  });

  it("waits while a required check is missing or still running", () => {
    expect(assessReadiness({ ...base, checks: green.slice(1) }, policy).route).toBe("wait");
    const running = green.map((c, i) => (i === 0 ? { ...c, status: "in_progress" as const, conclusion: null } : c));
    expect(assessReadiness({ ...base, checks: running }, policy).route).toBe("wait");
  });

  it("sends a failed required check back to the agent", () => {
    const failed = green.map((c, i) => (i === 0 ? { ...c, conclusion: "failure" as const } : c));
    expect(assessReadiness({ ...base, checks: failed }, policy)).toMatchObject({ route: "fix" });
  });

  it("sends open medium findings back to the agent, ignores resolved ones", () => {
    expect(assessReadiness({ ...base, findings: [finding("medium")] }, policy).route).toBe("fix");
    expect(assessReadiness({ ...base, findings: [finding("high", "resolved")] }, policy).route).toBe("eligible");
  });

  it("routes a skipped review to a person: no review evidence", () => {
    const r = assessReadiness({ ...base, review: { reviewedSha: HEAD, skipped: true, inProgress: false } }, policy);
    expect(r.route).toBe("human");
  });

  it("routes protected paths to a person even when everything is green", () => {
    const r = assessReadiness({ ...base, changedFiles: ["puzzles/002-activity-feed-pagination/answer.json"] }, policy);
    expect(r.route).toBe("human");
    expect(r.reasons.join(" ")).toMatch(/answer\.json/);
  });

  it("a failed check outranks a protected path: fix first, then a person", () => {
    const failed = green.map((c, i) => (i === 0 ? { ...c, conclusion: "failure" as const } : c));
    expect(assessReadiness({ ...base, checks: failed, changedFiles: ["factory/gate.yml"] }, policy).route).toBe("fix");
  });
});
