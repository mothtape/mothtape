/**
 * Produces a machine-readable proof that one puzzle is fair:
 *   1. structure    — scripts/verify-puzzles.ts checks pass for this puzzle
 *   2. one-line fix — fixed/ differs from after/ only on the answer line(s), across every file
 *   3. behaviour    — check.test.ts has exactly two tests, `defect reproduces on after/` and
 *                     `fix resolves it on fixed/`; each makes an assertion and passes, and each
 *                     fails when after/ and fixed/ are swapped, so it depends on the fix
 *
 *   npx tsx scripts/puzzle-proof.ts puzzles/004-invite-expiry [--out proof.json]
 *
 * Exit code 0 only when all three hold. A step that cannot be checked (an unreadable answer key,
 * a test run that never happened) fails with the reason; it never passes by default.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import type { Answer } from "../src/core/puzzle";
import { readAnswer, readMeta } from "./lib/puzzle-files";
import { verifyPuzzle } from "./verify-puzzles";

export type Step = { name: string; ok: boolean; detail: string };
export type Proof = { puzzle: string; ok: boolean; steps: Step[] };

export type TestResult = { name: string; status: string; message?: string };
/** One Vitest run of a check.test.ts. `ran` is false when Vitest wrote no report. */
export type TestRun = { ran: boolean; exitCode: number | null; tests: TestResult[]; error: string };
/** Runs a puzzle's check.test.ts; `swapped` exchanges the after/ and fixed/ trees. */
export type TestRunner = (dir: string, swapped: boolean) => TestRun;

const ROOT = resolve(import.meta.dirname, "..");
export const TEST_NAMES = ["defect reproduces on after/", "fix resolves it on fixed/"] as const;

const oneLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").trim();

/** Every file under `dir`, as sorted posix paths relative to it. Empty when `dir` does not exist. */
function listFiles(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? listFiles(join(dir, d.name), `${prefix}${d.name}/`) : [`${prefix}${d.name}`]))
    .sort();
}

/**
 * What `fixed/` changes relative to `after/`, for every file in either tree: the changed 1-based
 * lines, or `null` when the file was added, removed or changed length. Identical files are left out.
 */
export function fixFootprint(dir: string): Map<string, number[] | null> {
  const footprint = new Map<string, number[] | null>();
  const files = [...new Set([...listFiles(join(dir, "after")), ...listFiles(join(dir, "fixed"))])].sort();
  for (const file of files) {
    const afterPath = join(dir, "after", file);
    const fixedPath = join(dir, "fixed", file);
    if (!existsSync(afterPath) || !existsSync(fixedPath)) {
      footprint.set(file, null);
      continue;
    }
    const after = readFileSync(afterPath, "utf8").split("\n");
    const fixed = readFileSync(fixedPath, "utf8").split("\n");
    if (after.length !== fixed.length) {
      footprint.set(file, null);
      continue;
    }
    const changed = after.flatMap((line, i) => (line !== fixed[i] ? [i + 1] : []));
    if (changed.length) footprint.set(file, changed);
  }
  return footprint;
}

/** The fix may touch only the answer line and its `accept` lines, in whichever files they name. */
export function judgeFix(answer: Answer, footprint: Map<string, number[] | null>): Step {
  const name = "one-line fix";
  const targets = new Map<string, Set<number>>();
  for (const ref of [answer, ...(answer.accept ?? [])]) {
    targets.set(ref.file, (targets.get(ref.file) ?? new Set<number>()).add(ref.line));
  }
  const answerLines = [...targets].map(([file, lines]) => `${file} [${[...lines].join(", ")}]`).join("; ");
  if (footprint.size === 0) {
    return { name, ok: false, detail: `fixed/ is identical to after/; the fix must change answer line(s) ${answerLines}` };
  }
  const problems: string[] = [];
  for (const [file, lines] of footprint) {
    if (lines === null) {
      problems.push(`fixed/ adds, removes or resizes ${file}; a fix must replace the answer line(s) only`);
      continue;
    }
    const outside = lines.filter((l) => !targets.get(file)?.has(l));
    if (outside.length) problems.push(`fixed/ changes ${file} lines [${outside.join(", ")}], which are not answer lines`);
  }
  const changes = [...footprint].map(([file, lines]) => `${file} [${(lines ?? []).join(", ")}]`).join("; ");
  return {
    name,
    ok: problems.length === 0,
    detail: problems.length ? `${problems.join("; ")}; answer line(s) ${answerLines}` : `fixed/ changes ${changes}; answer line(s) ${answerLines}`,
  };
}

/**
 * Both tests pass on their own trees, and both fail once after/ and fixed/ are swapped. A test
 * that passes either way (empty, or asserting nothing about the fix) proves nothing.
 */
export function judgeBehaviour(asIs: TestRun, swapped: TestRun): Step {
  const name = "behaviour";
  if (!asIs.ran) return { name, ok: false, detail: `tests did not run: ${asIs.error}` };
  const problems: string[] = [];
  const found = asIs.tests.map((t) => t.name);
  if (asIs.tests.length !== TEST_NAMES.length || !TEST_NAMES.every((n) => found.includes(n))) {
    const listed = found.length ? found.map((n) => `"${n}"`).join(", ") : "none";
    problems.push(`check.test.ts must have exactly the tests "${TEST_NAMES.join('" and "')}" (found ${listed})`);
  }
  for (const t of asIs.tests) {
    if (t.status !== "passed") problems.push(`"${t.name}" ${t.status}${t.message ? ` (${t.message})` : ""}`);
  }
  if (problems.length === 0 && asIs.exitCode !== 0) problems.push(`vitest exited with ${asIs.exitCode}: ${asIs.error}`);
  if (!swapped.ran) {
    problems.push(`the swapped run did not happen: ${swapped.error}`);
  } else {
    for (const n of TEST_NAMES) {
      const t = swapped.tests.find((s) => s.name === n);
      if (t?.status !== "failed") {
        problems.push(`"${n}" ${t ? t.status : "did not run"} with after/ and fixed/ swapped; it must fail there to show it depends on the fix`);
      }
    }
  }
  return {
    name,
    ok: problems.length === 0,
    detail: problems.length
      ? problems.join("; ")
      : `${asIs.tests.map((t) => `${t.name}: ${t.status}`).join("; ")}; both fail with after/ and fixed/ swapped`,
  };
}

/** A Vitest config that runs a check.test.ts with its `./after/` and `./fixed/` imports exchanged. */
function swappedConfig(dir: string): string {
  // Vite applies an alias with String.replace, so `$` in a path must be escaped.
  const tree = (name: string) => JSON.stringify(`${dir.split(sep).join("/")}/${name}/`.replaceAll("$", () => "$$"));
  return `// Written by scripts/puzzle-proof.ts into a temp directory; removed after the run.
export default {
  root: ${JSON.stringify(ROOT)},
  resolve: {
    alias: [
      { find: /^\\.\\/after\\//, replacement: ${tree("fixed")} },
      { find: /^\\.\\/fixed\\//, replacement: ${tree("after")} },
    ],
  },
  test: { include: ["puzzles/**/check.test.ts"], environment: "node", testTimeout: 20000 },
};
`;
}

/**
 * Runs the puzzle's check.test.ts once, every test required to make at least one assertion.
 * The JSON report goes to a fresh temp directory that is removed afterwards: nothing is left in
 * the checkout, and a run that wrote no report cannot read an older one.
 */
export function runVitest(dir: string, swapped: boolean): TestRun {
  const tmp = mkdtempSync(join(tmpdir(), "puzzle-proof-"));
  try {
    const report = join(tmp, "report.json");
    const args = [
      join(ROOT, "node_modules", "vitest", "vitest.mjs"),
      "run",
      join(dir, "check.test.ts"),
      "--expect.requireAssertions",
      "--reporter=json",
      `--outputFile=${report}`,
    ];
    if (swapped) {
      const config = join(tmp, "swapped.config.mjs");
      writeFileSync(config, swappedConfig(dir));
      args.push(`--config=${config}`, `--root=${ROOT}`);
    }
    const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
    const error = (r.error ? r.error.message : `${r.stderr ?? ""}${r.stdout ?? ""}`).slice(-2000);
    if (!existsSync(report)) return { ran: false, exitCode: r.status, tests: [], error: error || "vitest wrote no report" };
    const json = JSON.parse(readFileSync(report, "utf8")) as {
      testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[];
    };
    const tests = json.testResults.flatMap((t) =>
      t.assertionResults.map((a) => {
        const message = a.failureMessages?.[0]?.split("\n")[0];
        return message ? { name: a.title, status: a.status, message } : { name: a.title, status: a.status };
      }),
    );
    return { ran: true, exitCode: r.status, tests, error };
  } catch (e) {
    return { ran: false, exitCode: null, tests: [], error: oneLine(e) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Every step is checked independently; one that throws fails with the reason instead of crashing the proof. */
function attempt(name: string, prove: () => Step): Step {
  try {
    return prove();
  } catch (e) {
    return { name, ok: false, detail: `could not be checked: ${oneLine(e)}` };
  }
}

export function provePuzzle(dirArg: string, runTests: TestRunner = runVitest): Proof {
  const dir = resolve(dirArg);
  const steps = [
    attempt("structure", () => {
      const problems = verifyPuzzle(dir);
      return { name: "structure", ok: problems.length === 0, detail: problems.length ? problems.join("; ") : "verify-puzzles checks pass" };
    }),
    attempt("one-line fix", () => judgeFix(readAnswer(dir), fixFootprint(dir))),
    attempt("behaviour", () => judgeBehaviour(runTests(dir, false), runTests(dir, true))),
  ];
  let puzzle = basename(dir);
  try {
    const meta = readMeta(dir);
    puzzle = `${meta.id}-${meta.slug}`;
  } catch {
    // structure already reports an unreadable puzzle.json; the directory name identifies the puzzle.
  }
  return { puzzle, ok: steps.every((s) => s.ok), steps };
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
