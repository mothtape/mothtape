import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Answer, PuzzleMeta } from "../../src/core/puzzle";

export const PUZZLES_DIR = resolve(import.meta.dirname, "..", "..", "puzzles");

export type PuzzleDir = { dir: string; name: string };

export function listPuzzleDirs(root = PUZZLES_DIR): PuzzleDir[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{3}-[a-z0-9-]+$/.test(d.name))
    .map((d) => ({ dir: join(root, d.name), name: d.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function readMeta(dir: string): PuzzleMeta {
  return PuzzleMeta.parse(JSON.parse(readFileSync(join(dir, "puzzle.json"), "utf8")));
}

export function readAnswer(dir: string): Answer {
  return Answer.parse(JSON.parse(readFileSync(join(dir, "answer.json"), "utf8")));
}

export function readStoredDiff(dir: string): string | null {
  const p = join(dir, "pr.diff");
  return existsSync(p) ? readFileSync(p, "utf8") : null;
}

/**
 * The pull request of a puzzle is exactly `base/ -> after/`, with repo-relative paths.
 * Index lines carry blob hashes, so they are dropped to keep the file stable.
 */
export function generateDiff(dir: string): string {
  const run = spawnSync(
    "git",
    ["-c", "core.autocrlf=false", "diff", "--no-index", "--no-color", "-U3", "base", "after"],
    { cwd: dir, encoding: "utf8" },
  );
  if (run.status !== 0 && run.status !== 1) {
    throw new Error(`git diff failed in ${dir}: ${run.stderr}`);
  }
  return run.stdout
    .split("\n")
    .filter((l) => !l.startsWith("index "))
    .map((l) =>
      l
        .replace(/^diff --git a\/base\/(\S+) b\/after\/(\S+)$/, "diff --git a/$1 b/$2")
        .replace(/^--- a\/base\//, "--- a/")
        .replace(/^\+\+\+ b\/after\//, "+++ b/"),
    )
    .join("\n");
}
