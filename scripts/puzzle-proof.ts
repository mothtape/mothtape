/**
 * Produces a machine-readable proof that one puzzle is fair:
 *   1. structure   — scripts/verify-puzzles.ts checks pass for this puzzle
 *   2. one-line fix — fixed/ differs from after/ only on the answer line(s)
 *   3. behaviour   — check.test.ts: the defect reproduces on after/ and the fix resolves it
 *
 *   npx tsx scripts/puzzle-proof.ts puzzles/004-invite-expiry [--out proof.json]
 *
 * Exit code 0 only when all three hold.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { readAnswer, readMeta } from "./lib/puzzle-files";
import { verifyPuzzle } from "./verify-puzzles";

type Step = { name: string; ok: boolean; detail: string };

/** New-side lines of `after/` that `fixed/` changes, per file (1-based). */
export function fixFootprint(dir: string, file: string): number[] {
  const after = readFileSync(join(dir, "after", file), "utf8").split("\n");
  const fixedPath = join(dir, "fixed", file);
  if (!existsSync(fixedPath)) return [];
  const fixed = readFileSync(fixedPath, "utf8").split("\n");
  if (after.length !== fixed.length) return [-1]; // the fix added or removed lines
  const changed: number[] = [];
  after.forEach((line, i) => {
    if (line !== fixed[i]) changed.push(i + 1);
  });
  return changed;
}

function runChecks(dir: string): { ok: boolean; tests: { name: string; status: string }[]; raw: string } {
  const root = resolve(import.meta.dirname, "..");
  const report = join(root, ".puzzle-proof.json");
  const r = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["vitest", "run", join(dir, "check.test.ts"), "--reporter=json", `--outputFile=${report}`],
    { cwd: root, encoding: "utf8", shell: process.platform === "win32" },
  );
  if (!existsSync(report)) return { ok: false, tests: [], raw: (r.stderr || r.stdout).slice(-2000) };
  const json = JSON.parse(readFileSync(report, "utf8")) as {
    testResults: { assertionResults: { title: string; status: string }[] }[];
  };
  const tests = json.testResults.flatMap((t) => t.assertionResults.map((a) => ({ name: a.title, status: a.status })));
  const want = ["defect reproduces on after/", "fix resolves it on fixed/"];
  const ok = want.every((w) => tests.some((t) => t.name === w && t.status === "passed")) && tests.length === 2;
  return { ok, tests, raw: "" };
}

export function provePuzzle(dirArg: string): { puzzle: string; ok: boolean; steps: Step[] } {
  const dir = resolve(dirArg);
  const steps: Step[] = [];

  const problems = verifyPuzzle(dir);
  steps.push({ name: "structure", ok: problems.length === 0, detail: problems.length ? problems.join("; ") : "verify-puzzles checks pass" });

  const answer = readAnswer(dir);
  const targets = new Set([answer.line, ...(answer.accept ?? []).filter((a) => a.file === answer.file).map((a) => a.line)]);
  const footprint = fixFootprint(dir, answer.file);
  const fixOk = footprint.length > 0 && footprint.every((l) => targets.has(l));
  steps.push({
    name: "one-line fix",
    ok: fixOk,
    detail:
      footprint[0] === -1
        ? "fixed/ adds or removes lines; a fix must replace the answer line(s) only"
        : `fixed/ changes ${answer.file} lines [${footprint.join(", ")}]; answer line(s) [${[...targets].join(", ")}]`,
  });

  const checks = runChecks(dir);
  steps.push({
    name: "behaviour",
    ok: checks.ok,
    detail: checks.tests.length ? checks.tests.map((t) => `${t.name}: ${t.status}`).join("; ") : `tests did not run: ${checks.raw}`,
  });

  const meta = readMeta(dir);
  return { puzzle: `${meta.id}-${meta.slug}`, ok: steps.every((s) => s.ok), steps };
}

if (process.argv[1]?.endsWith("puzzle-proof.ts")) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("usage: npx tsx scripts/puzzle-proof.ts puzzles/NNN-slug [--out proof.json]");
    process.exit(64);
  }
  const outIdx = process.argv.indexOf("--out");
  const proof = { ...provePuzzle(dir), provedAt: new Date().toISOString() };
  const text = JSON.stringify(proof, null, 2);
  if (outIdx > 0 && process.argv[outIdx + 1]) writeFileSync(process.argv[outIdx + 1]!, text + "\n");
  console.log(text);
  console.error(proof.ok ? `PROOF OK: ${basename(dir)}` : `PROOF FAILED: ${basename(dir)}`);
  process.exit(proof.ok ? 0 : 1);
}
