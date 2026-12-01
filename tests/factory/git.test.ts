import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CODING_TOOLS } from "../../factory/lib/agent";
import { assertClean, dirtyPaths, discardChanges } from "../../factory/lib/git";
import { must, run } from "../../factory/lib/sh";

let root: string;
let repo: string;
const git = (...args: string[]) => must("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "factory-git-"));
  repo = join(root, "repo");
  must("git", ["init", "-q", repo]);
  must("git", ["config", "core.autocrlf", "false"], { cwd: repo });
  writeFileSync(join(repo, ".gitignore"), ".env\n");
  writeFileSync(join(repo, "kept.txt"), "kept\n");
  writeFileSync(join(repo, "edited.txt"), "original\n");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("assertClean", () => {
  it("passes on a clean checkout", () => {
    expect(() => assertClean(repo)).not.toThrow();
  });

  it("refuses a checkout with a person's uncommitted or untracked work", () => {
    writeFileSync(join(repo, "edited.txt"), "my local change\n");
    expect(() => assertClean(repo)).toThrow(/clean working tree.*edited\.txt/);
    git("checkout", "--", "edited.txt");
    writeFileSync(join(repo, "notes.md"), "draft\n");
    expect(() => assertClean(repo)).toThrow(/notes\.md/);
  });
});

describe("discardChanges", () => {
  it("drops edits, staged deletions and untracked files, and keeps ignored ones", () => {
    git("rm", "-q", "kept.txt");
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    writeFileSync(join(repo, "scratch.ts"), "probe\n");
    writeFileSync(join(repo, ".env"), "SECRET=1\n");

    discardChanges(repo);

    expect(dirtyPaths(repo)).toEqual([]);
    expect(must("git", ["diff", "--cached", "--name-only"], { cwd: repo })).toBe("");
    expect(existsSync(join(repo, "kept.txt"))).toBe(true);
    expect(readFileSync(join(repo, "edited.txt"), "utf8")).toBe("original\n");
    expect(existsSync(join(repo, "scratch.ts"))).toBe(false);
    expect(existsSync(join(repo, ".env"))).toBe(true);
  });
});

describe("the agent's delete tools stay inside the worktree", () => {
  it("offers no plain rm, only git rm and git clean with explicit paths", () => {
    expect(CODING_TOOLS.filter((t) => /^Bash\(rm\b/.test(t))).toEqual([]);
    expect(CODING_TOOLS).toContain("Bash(git clean -f -- *)");
  });

  it("git clean removes the agent's scratch file but refuses a path outside the repository", () => {
    const outside = join(root, "outside.txt");
    writeFileSync(outside, "not the agent's\n");
    writeFileSync(join(repo, "scratch.ts"), "probe\n");

    const escape = run("git", ["clean", "-f", "--", "../outside.txt"], { cwd: repo });
    expect(escape.code).not.toBe(0);
    expect(existsSync(outside)).toBe(true);
    expect(run("git", ["clean", "-f", "--", outside], { cwd: repo }).code).not.toBe(0);
    expect(existsSync(outside)).toBe(true);

    must("git", ["clean", "-f", "--", "scratch.ts"], { cwd: repo });
    expect(existsSync(join(repo, "scratch.ts"))).toBe(false);
  });

  it("git clean with explicit paths never touches ignored files", () => {
    writeFileSync(join(repo, ".env"), "SECRET=1\n");
    must("git", ["clean", "-f", "--", "."], { cwd: repo });
    expect(existsSync(join(repo, ".env"))).toBe(true);
  });
});
