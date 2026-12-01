import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { failedRequiredJobs, jobOf, logExcerpt } from "../../factory/lib/ci";
import type { CheckRun } from "../../factory/lib/types";

const HEAD = "0b16532aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const JOB = "https://github.com/mothtape/mothtape/actions/runs/46723368880/job/142914733109";

const check = (over: Partial<CheckRun>): CheckRun => ({
  id: 1,
  name: "build and e2e",
  head_sha: HEAD,
  app: { slug: "github-actions" },
  status: "completed",
  conclusion: "failure",
  details_url: JOB,
  ...over,
});

describe("jobOf", () => {
  it("reads the run and job ids from an Actions job URL", () => {
    expect(jobOf(JOB)).toEqual({ runId: 46723368880, jobId: 142914733109 });
  });
  it("is null for anything that is not an Actions job", () => {
    expect(jobOf("https://example.com/checks/1")).toBeNull();
    expect(jobOf(null)).toBeNull();
  });
});

describe("failedRequiredJobs", () => {
  const required = ["typecheck, lint, unit, puzzles", "build and e2e"];

  it("lists a required check that failed on the head commit", () => {
    const checks = [check({ id: 2, name: "typecheck, lint, unit, puzzles", conclusion: "success" }), check({ id: 3 })];
    expect(failedRequiredJobs(checks, required, HEAD)).toEqual([
      { name: "build and e2e", conclusion: "failure", url: JOB, runId: 46723368880, jobId: 142914733109 },
    ]);
  });

  it("uses only the latest run of a check, so a passing rerun clears it", () => {
    const checks = [check({ id: 3 }), check({ id: 9, conclusion: "success" })];
    expect(failedRequiredJobs(checks, required, HEAD)).toEqual([]);
  });

  it("ignores other commits, other apps, optional checks and checks still running", () => {
    const checks = [
      check({ id: 4, head_sha: "f".repeat(40) }),
      check({ id: 5, name: "build and e2e", app: { slug: "someone-else" } }),
      check({ id: 6, name: "optional lint" }),
      check({ id: 7, name: "typecheck, lint, unit, puzzles", status: "in_progress", conclusion: null }),
    ];
    expect(failedRequiredJobs(checks, required, HEAD)).toEqual([]);
  });

  it("counts a timeout or a cancellation as a failure", () => {
    expect(failedRequiredJobs([check({ conclusion: "timed_out" })], required, HEAD)).toHaveLength(1);
    expect(failedRequiredJobs([check({ conclusion: "cancelled" })], required, HEAD)).toHaveLength(1);
  });

  it("triages every check readiness sends to fix: anything completed without success", () => {
    for (const conclusion of ["skipped", "neutral", "action_required", null] as const) {
      const out = failedRequiredJobs([check({ conclusion })], required, HEAD);
      expect(out, String(conclusion)).toHaveLength(1);
      expect(out[0]!.conclusion).toBe(conclusion ?? "none");
    }
  });

  it("keeps a failed check whose URL is not a job URL, reading its log by the check run's id", () => {
    expect(failedRequiredJobs([check({ id: 142914733109, details_url: "https://github.com/mothtape/mothtape/runs/142914733109" })], required, HEAD)).toEqual([
      { name: "build and e2e", conclusion: "failure", url: "https://github.com/mothtape/mothtape/runs/142914733109", runId: null, jobId: 142914733109 },
    ]);
    expect(failedRequiredJobs([check({ id: 77, details_url: null })], required, HEAD)).toEqual([
      { name: "build and e2e", conclusion: "failure", url: null, runId: null, jobId: 77 },
    ]);
  });
});

describe("logExcerpt", () => {
  const log = readFileSync(join(import.meta.dirname, "fixtures", "e2e-failed-job.log"), "utf8");

  it("keeps the failing test, the assertion and both values, without timestamps", () => {
    const out = logExcerpt(log);
    expect(out).toContain("e2e/og.spec.ts:3:1 › /opengraph-image serves a PNG and the home page links to it");
    expect(out).toContain("strict mode violation: locator('meta[property=\"og:image\"]') resolved to 2 elements");
    expect(out).toContain('content="http://localhost:3000/opengraph-image');
    expect(out).toContain('content="http://localhost:3100/opengraph-image');
    expect(out).toContain("Process completed with exit code 1.");
    expect(out).not.toMatch(/^\d{4}-\d\d-\d\dT/m);
  });

  it("stays within the line budget and marks the gaps", () => {
    const out = logExcerpt(log, 20, 2);
    expect(out.split("\n").length).toBeLessThanOrEqual(21);
    expect(out).toContain("…");
  });

  it("falls back to the last lines when nothing looks like an error", () => {
    const quiet = Array.from({ length: 50 }, (_, i) => `2026-12-01T19:00:00.000Z line ${i}`).join("\n");
    const out = logExcerpt(quiet, 5);
    expect(out.split("\n")).toEqual(["line 45", "line 46", "line 47", "line 48", "line 49"]);
  });

  it("strips colour codes", () => {
    expect(logExcerpt("\u001b[31mError: boom\u001b[39m", 5)).toBe("Error: boom");
  });
});
