/**
 * Compiles puzzles/ into the two files the app imports:
 *   src/generated/puzzles.public.json  — metadata + parsed diff, no answers
 *   src/generated/answers.json         — answer keys, imported only by server code
 * Also (re)writes each puzzle's pr.diff from base/ -> after/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseUnifiedDiff } from "../src/core/diff";
import { generateDiff, listPuzzleDirs, readAnswer, readMeta } from "./lib/puzzle-files";

const OUT = resolve(import.meta.dirname, "..", "src", "generated");
mkdirSync(OUT, { recursive: true });

const puzzles = [];
const answers: Record<string, unknown> = {};

for (const { dir } of listPuzzleDirs()) {
  const meta = readMeta(dir);
  const diffText = generateDiff(dir);
  writeFileSync(join(dir, "pr.diff"), diffText);
  puzzles.push({ ...meta, diff: parseUnifiedDiff(diffText) });
  answers[meta.id] = readAnswer(dir);
}

writeFileSync(join(OUT, "puzzles.public.json"), JSON.stringify({ puzzles }, null, 2) + "\n");
writeFileSync(join(OUT, "answers.json"), JSON.stringify(answers, null, 2) + "\n");
console.log(`indexed ${puzzles.length} puzzle(s)`);
