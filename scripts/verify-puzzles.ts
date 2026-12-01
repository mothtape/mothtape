/**
 * Structural checks every puzzle must pass before it can ship.
 * The behavioural proof (defect reproduces on after/, fix resolves it) lives in
 * each puzzle's check.test.ts and runs with the unit tests.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findNewLine, parseUnifiedDiff } from "../src/core/diff";
import { generateDiff, listPuzzleDirs, readAnswer, readMeta, readStoredDiff } from "./lib/puzzle-files";

export function verifyPuzzle(dir: string): string[] {
  const problems: string[] = [];
  let meta;
  let answer;
  try {
    meta = readMeta(dir);
    answer = readAnswer(dir);
  } catch (e) {
    return [`invalid puzzle.json/answer.json: ${(e as Error).message}`];
  }

  if (!dir.replace(/\\/g, "/").endsWith(`/${meta.id}-${meta.slug}`)) {
    problems.push(`directory name must be ${meta.id}-${meta.slug}`);
  }

  const generated = generateDiff(dir);
  const stored = readStoredDiff(dir);
  if (stored === null) problems.push("pr.diff is missing (run npm run puzzles:index)");
  else if (stored !== generated) problems.push("pr.diff is stale: it no longer matches base/ -> after/");

  const diff = parseUnifiedDiff(generated);
  if (diff.length === 0) problems.push("base/ and after/ are identical: the PR is empty");
  for (const ref of [answer, ...(answer.accept ?? [])]) {
    if (!findNewLine(diff, ref.file, ref.line)) {
      problems.push(`answer ${ref.file}:${ref.line} is not a new-side line of the diff`);
    }
  }

  if (answer.type === "rule" && !meta.rules.some((r) => r.id === answer.ruleId)) {
    problems.push(`rule answer must name a ruleId from puzzle.json (got ${answer.ruleId ?? "none"})`);
  }
  if (answer.type === "requirement") {
    const i = answer.acceptanceIndex;
    if (i === undefined || i >= meta.ticket.acceptance.length) {
      problems.push("requirement answer must name a valid acceptanceIndex");
    }
  }
  if (!existsSync(join(dir, "fixed"))) problems.push("fixed/ is missing");
  if (!existsSync(join(dir, "check.test.ts"))) problems.push("check.test.ts is missing");
  return problems;
}

if (process.argv[1]?.endsWith("verify-puzzles.ts")) {
  let failed = 0;
  for (const { dir, name } of listPuzzleDirs()) {
    const problems = verifyPuzzle(dir);
    if (problems.length) {
      failed++;
      console.error(`✗ ${name}`);
      for (const p of problems) console.error(`    ${p}`);
    } else {
      console.log(`✓ ${name}`);
    }
  }
  process.exit(failed ? 1 : 0);
}
