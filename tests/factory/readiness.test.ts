import { describe, expect, it } from "vitest";
import { loadPolicy } from "../../factory/lib/gate";
import { assessReadiness, FORK_REASON, matchesProtected, type ReadinessInput } from "../../factory/lib/readiness";
import type { CheckRun, Finding, ReviewState } from "../../factory/lib/types";

const policy = loadPolicy();
const HEAD = "a1b2c3d4e5f6";

const green: CheckRun[] = policy.pull_request.required_checks.map((name, i) => ({
  id: 100 + i,
  name,
  head_sha: HEAD,
  app: { slug: "github-actions" },
  status: "completed",
  conclusion: "success",
}));

const reviewed: ReviewState = { reviewedSha: HEAD, skipped: false, failed: false, inProgress: false };

const base: ReadinessInput = {
  headSha: HEAD,
  fork: false,
  checks: green,
  review: reviewed,
  findings: [],
  changedFiles: ["src/components/GuessBoard.tsx"],
  changedFileCount: 1,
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
    const r = assessReadiness({ ...base, review: { ...reviewed, reviewedSha: "0ld5ha" } }, policy);
    expect(r.route).toBe("wait");
    expect(r.reasons.join(" ")).toMatch(/0ld5ha/);
  });

  it("waits while a review is running or there is none yet", () => {
    expect(assessReadiness({ ...base, review: { ...reviewed, reviewedSha: null, inProgress: true } }, policy).route).toBe("wait");
    expect(assessReadiness({ ...base, review: { ...reviewed, reviewedSha: null } }, policy).route).toBe("wait");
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
    const r = assessReadiness({ ...base, review: { ...reviewed, skipped: true } }, policy);
    expect(r.route).toBe("human");
  });

  it("routes protected paths to a person even when everything is green", () => {
    const r = assessReadiness({ ...base, changedFiles: ["puzzles/002-activity-feed-pagination/answer.json"] }, policy);
    expect(r.route).toBe("human");
    expect(r.reasons.join(" ")).toMatch(/answer\.json/);
  });

  it("routes a PR that changes what the required checks run to a person, however green they are", () => {
    // A PR could otherwise make `npm run check` pass by rewriting the script, a config it reads,
    // or the dependencies it installs, and still be called eligible.
    for (const path of [
      "package.json",
      "package-lock.json",
      ".npmrc",
      "tsconfig.json",
      "eslint.config.mjs",
      "vitest.config.ts",
      "vite.config.mts",
      "playwright.config.ts",
      "scripts/verify-puzzles.ts",
      "scripts/lib/load.ts",
    ]) {
      const r = assessReadiness({ ...base, changedFiles: [path] }, policy);
      expect(r.route, path).toBe("human");
      expect(r.reasons.join(" "), path).toContain(`protected path changed: ${path}`);
    }
    expect(matchesProtected("src/core/scripts/run.ts", policy.protected_paths)).toBe(false);
    expect(matchesProtected("tests/core/judge.test.ts", policy.protected_paths)).toBe(false);
  });

  it("a failed check outranks a protected path: fix first, then a person", () => {
    const failed = green.map((c, i) => (i === 0 ? { ...c, conclusion: "failure" as const } : c));
    expect(assessReadiness({ ...base, checks: failed, changedFiles: ["factory/gate.yml"] }, policy).route).toBe("fix");
  });

  describe("required checks only count when GitHub Actions ran them on the head commit", () => {
    it("ignores a same-named check from another app", () => {
      const forged = green.map((c) => ({ ...c, app: { slug: "some-other-app" } }));
      const r = assessReadiness({ ...base, checks: forged }, policy);
      expect(r.route).toBe("wait");
      expect(r.reasons.join(" ")).toMatch(/has not run/);
    });

    it("ignores a check that ran on another commit", () => {
      const elsewhere = green.map((c) => ({ ...c, head_sha: "0ld5ha" }));
      expect(assessReadiness({ ...base, checks: elsewhere }, policy).route).toBe("wait");
    });

    it("a passing check from another app cannot cover a failing one from GitHub Actions", () => {
      const failed = green.map((c, i) => (i === 0 ? { ...c, conclusion: "failure" as const } : c));
      const forgedPass = { ...green[0]!, id: 999, app: { slug: "some-other-app" } };
      expect(assessReadiness({ ...base, checks: [...failed, forgedPass] }, policy).route).toBe("fix");
    });

    it("uses the latest GitHub Actions run of a check (a re-run replaces a failure)", () => {
      const failedFirst = { ...green[0]!, id: 1, conclusion: "failure" as const };
      expect(assessReadiness({ ...base, checks: [failedFirst, ...green] }, policy).route).toBe("eligible");
      const rerunFailed = { ...green[0]!, id: 999, conclusion: "failure" as const };
      expect(assessReadiness({ ...base, checks: [...green, rerunFailed] }, policy).route).toBe("fix");
    });
  });

  it("routes a fork pull request to a person, whatever its evidence", () => {
    const r = assessReadiness({ ...base, fork: true }, policy);
    expect(r).toMatchObject({ route: "human", reasons: [FORK_REASON] });
    expect(assessReadiness({ ...base, fork: true, checks: [], review: { ...reviewed, reviewedSha: null } }, policy).route).toBe("human");
  });

  it("does not wait forever on a failed review: a person takes it", () => {
    const r = assessReadiness({ ...base, review: { ...reviewed, reviewedSha: null, failed: true } }, policy);
    expect(r.route).toBe("human");
    expect(r.reasons.join(" ")).toMatch(/failed/);
  });

  it("does not wait forever on an unfinished skipped review", () => {
    expect(assessReadiness({ ...base, review: { ...reviewed, reviewedSha: null, skipped: true } }, policy).route).toBe("human");
  });

  it("routes to a person when not every changed file could be listed", () => {
    const r = assessReadiness({ ...base, changedFileCount: 3001 }, policy);
    expect(r.route).toBe("human");
    expect(r.reasons.join(" ")).toMatch(/3001/);
  });
});
