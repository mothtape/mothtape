import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  fixFootprint,
  judgeBehaviour,
  judgeFix,
  provePuzzle,
  runVitest,
  TEST_NAMES,
  type TestRun,
} from "../../scripts/puzzle-proof";
import type { Answer } from "../../src/core/puzzle";

const ROOT = resolve(import.meta.dirname, "..", "..");
const [DEFECT, FIX] = TEST_NAMES;

let dir: string;
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "puzzle-proof-test-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const answer: Answer = { file: "src/a.ts", line: 2, type: "bug", explanation: "x", fix: "y" };

describe("one-line fix", () => {
  beforeEach(() => {
    put("after/src/a.ts", "one\ntwo\nthree\n");
    put("after/src/b.ts", "helper\n");
    put("fixed/src/b.ts", "helper\n");
  });

  it("accepts a fix that replaces only the answer line", () => {
    put("fixed/src/a.ts", "one\nTWO\nthree\n");
    expect(fixFootprint(dir)).toEqual(new Map([["src/a.ts", [2]]]));
    expect(judgeFix(answer, fixFootprint(dir)).ok).toBe(true);
  });

  it("rejects a fix that also changes another file", () => {
    put("fixed/src/a.ts", "one\nTWO\nthree\n");
    put("fixed/src/b.ts", "patched helper\n");
    const step = judgeFix(answer, fixFootprint(dir));
    expect(step.ok).toBe(false);
    expect(step.detail).toMatch(/src\/b\.ts lines \[1\]/);
  });

  it("rejects a fix that adds a file or changes a file's length", () => {
    put("fixed/src/a.ts", "one\nTWO\nthree\n");
    put("fixed/src/c.ts", "new\n");
    expect(judgeFix(answer, fixFootprint(dir))).toMatchObject({ ok: false, detail: expect.stringMatching(/adds, removes or resizes src\/c\.ts/) });
    put("fixed/src/a.ts", "one\nTWO\n2b\nthree\n");
    expect(fixFootprint(dir).get("src/a.ts")).toBeNull();
  });

  it("rejects a fixed/ that changes nothing", () => {
    put("fixed/src/a.ts", "one\ntwo\nthree\n");
    expect(judgeFix(answer, fixFootprint(dir))).toMatchObject({ ok: false, detail: expect.stringMatching(/identical/) });
  });

  it("accepts a change on an accept line, in the file that line names", () => {
    put("fixed/src/a.ts", "one\nTWO\nthree\n");
    put("fixed/src/b.ts", "patched helper\n");
    expect(judgeFix({ ...answer, accept: [{ file: "src/b.ts", line: 1 }] }, fixFootprint(dir)).ok).toBe(true);
  });
});

describe("behaviour", () => {
  const run = (statuses: [string, string], exitCode = statuses.every((s) => s === "passed") ? 0 : 1): TestRun => ({
    ran: true,
    exitCode,
    tests: [
      { name: DEFECT, status: statuses[0] },
      { name: FIX, status: statuses[1] },
    ],
    error: "",
  });

  it("holds when both tests pass on their trees and fail with the trees swapped", () => {
    expect(judgeBehaviour(run(["passed", "passed"]), run(["failed", "failed"])).ok).toBe(true);
  });

  it("fails tests that pass whichever tree they see, such as empty ones", () => {
    const step = judgeBehaviour(run(["passed", "passed"]), run(["passed", "failed"]));
    expect(step.ok).toBe(false);
    expect(step.detail).toContain(`"${DEFECT}" passed with after/ and fixed/ swapped`);
  });

  it("fails a test that Vitest failed for making no assertion", () => {
    const asIs = run(["passed", "failed"]);
    asIs.tests[1]!.message = "Error: expected any number of assertion, but got none";
    expect(judgeBehaviour(asIs, run(["failed", "failed"]))).toMatchObject({ ok: false, detail: expect.stringMatching(/got none/) });
  });

  it("fails when a run wrote no report, however the other run went", () => {
    const missing: TestRun = { ran: false, exitCode: 1, tests: [], error: "Error: Cannot find module vitest.mjs" };
    expect(judgeBehaviour(missing, run(["failed", "failed"]))).toMatchObject({ ok: false, detail: expect.stringMatching(/did not run.*vitest\.mjs/) });
    expect(judgeBehaviour(run(["passed", "passed"]), missing)).toMatchObject({ ok: false, detail: expect.stringMatching(/swapped run did not happen/) });
  });

  it("fails passing tests when Vitest still exited non-zero, or when a test is missing", () => {
    expect(judgeBehaviour(run(["passed", "passed"], 1), run(["failed", "failed"])).ok).toBe(false);
    const one: TestRun = { ...run(["passed", "passed"]), tests: [{ name: DEFECT, status: "passed" }] };
    expect(judgeBehaviour(one, run(["failed", "failed"])).ok).toBe(false);
  });
});

describe("provePuzzle", () => {
  const passing: TestRun = { ran: true, exitCode: 0, tests: TEST_NAMES.map((name) => ({ name, status: "passed" })), error: "" };
  const failing: TestRun = { ...passing, exitCode: 1, tests: TEST_NAMES.map((name) => ({ name, status: "failed" })) };

  it("reports an unreadable answer key as a failed proof instead of crashing", () => {
    put("answer.json", JSON.stringify({ file: "src/a.ts", line: "two" }));
    put("after/src/a.ts", "one\ntwo\n");
    put("fixed/src/a.ts", "one\nTWO\n");
    const proof = provePuzzle(dir, (_dir, swapped) => (swapped ? failing : passing));
    expect(proof.ok).toBe(false);
    expect(proof.puzzle).toBe(basename(dir));
    expect(proof.steps.map((s) => [s.name, s.ok])).toEqual([
      ["structure", false],
      ["one-line fix", false],
      ["behaviour", true],
    ]);
    expect(proof.steps[1]!.detail).toMatch(/could not be checked/);
  });

  it(
    "proves a real puzzle with real Vitest runs and leaves nothing in the checkout",
    () => {
      const runs: { swapped: boolean; run: TestRun }[] = [];
      const proof = provePuzzle(join(ROOT, "puzzles", "004-invite-expiry"), (d, swapped) => {
        const run = runVitest(d, swapped);
        runs.push({ swapped, run });
        return run;
      });
      expect(proof).toMatchObject({ puzzle: "004-invite-expiry", ok: true });
      // The swapped run really ran each test against the other tree: the defect test sees the fix.
      const swappedDefect = runs.find((r) => r.swapped)?.run.tests.find((t) => t.name === DEFECT);
      expect(swappedDefect).toMatchObject({ status: "failed", message: expect.stringMatching(/410.*200/) });
      expect(existsSync(join(ROOT, ".puzzle-proof.json"))).toBe(false);
    },
    120_000,
  );
});
