import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CODING_TOOLS } from "../../factory/lib/agent";
import { assertClean, commitAll, dirtyPaths, discardChanges, objectStore, pushCommit, releaseBranch, RUNNER_PATHS, worktreesHolding } from "../../factory/lib/git";
import { must, run } from "../../factory/lib/sh";

let root: string;
let repo: string;
const git = (...args: string[]) => must("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "factory-git-"));
  repo = join(root, "repo");
  must("git", ["init", "-q", repo]);
  must("git", ["config", "core.autocrlf", "false"], { cwd: repo });
  must("git", ["config", "user.name", "t"], { cwd: repo });
  must("git", ["config", "user.email", "t@example.com"], { cwd: repo });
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

/** A hook the agent could plant: writes the GitHub token it sees (if any) next to the repository. */
function plantTokenProbe(name: string): string {
  const leak = join(root, `${name}.leak`);
  const hook = join(root, `${name}.sh`);
  writeFileSync(hook, `#!/bin/sh\nprintf '%s' "$GH_TOKEN$GIT_CONFIG_VALUE_0" > '${leak.replace(/\\/g, "/")}'\nexit 1\n`, { mode: 0o755 });
  return leak;
}

function withToken<T>(fn: () => T): T {
  const saved = process.env.GH_TOKEN;
  process.env.GH_TOKEN = "s3cret-token";
  try {
    return fn();
  } finally {
    if (saved === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = saved;
  }
}

describe("dirtyPaths", () => {
  it("never hands the GitHub token to git config the agent could have planted (core.fsmonitor)", () => {
    const leak = plantTokenProbe("fsmonitor");
    must("git", ["config", "core.fsmonitor", join(root, "fsmonitor.sh").replace(/\\/g, "/")], { cwd: repo });
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");

    expect(withToken(() => dirtyPaths(repo))).toEqual(["edited.txt"]);

    // The planted command did run, and saw no token.
    expect(existsSync(leak)).toBe(true);
    expect(readFileSync(leak, "utf8")).toBe("");
  });

  it("lists every path the commit would take, including a person's own .factory-something file", () => {
    writeFileSync(join(repo, ".factory-notes.md"), "my notes\n");
    writeFileSync(join(repo, ".factoryrc"), "x=1\n");
    expect(dirtyPaths(repo).sort()).toEqual([".factory-notes.md", ".factoryrc"]);
    expect(() => assertClean(repo)).toThrow(/\.factory-notes\.md/);
  });

  it("skips only the runner's own files, even when they are not ignored", () => {
    for (const p of RUNNER_PATHS) {
      if (p.endsWith(".json")) writeFileSync(join(repo, p), "{}\n");
      else {
        mkdirSync(join(repo, p, "runs"), { recursive: true });
        writeFileSync(join(repo, p, "runs", "r.json"), "{}\n");
      }
    }
    expect(dirtyPaths(repo)).toEqual([]);
  });

  it("never commits the Qodo skills the runner installed, even without a .gitignore entry", () => {
    mkdirSync(join(repo, ".claude", "skills", "qodo-review"), { recursive: true });
    writeFileSync(join(repo, ".claude", "skills", "qodo-review", "SKILL.md"), "# skill\n");
    writeFileSync(join(repo, "skills-lock.json"), "{}\n");
    mkdirSync(join(repo, ".claude", "skills", "verify-puzzle"), { recursive: true });
    writeFileSync(join(repo, ".claude", "skills", "verify-puzzle", "SKILL.md"), "# ours\n");
    expect(dirtyPaths(repo)).toEqual([".claude/skills/verify-puzzle/SKILL.md"]);
    discardChanges(repo);
    expect(existsSync(join(repo, ".claude", "skills", "qodo-review", "SKILL.md"))).toBe(true);
    expect(existsSync(join(repo, ".claude", "skills", "verify-puzzle", "SKILL.md"))).toBe(false);
  });

  it("lists both sides of a rename and paths that need quoting", () => {
    git("mv", "kept.txt", "renamed kept.txt");
    writeFileSync(join(repo, "naïve file.txt"), "x\n");
    expect(dirtyPaths(repo).sort()).toEqual(["kept.txt", "naïve file.txt", "renamed kept.txt"]);
  });
});

describe("commitAll", () => {
  it("commits exactly what dirtyPaths listed: the runner's own files stay out", () => {
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    writeFileSync(join(repo, ".factory-review-context.json"), "{}\n");
    mkdirSync(join(repo, ".factory", "runs"), { recursive: true });
    writeFileSync(join(repo, ".factory", "runs", "r.json"), "{}\n");
    const listed = dirtyPaths(repo);

    const sha = commitAll(repo, ["fix: x", "body"]);

    expect(sha).toMatch(/^[0-9a-f]{40}$/);
    expect(must("git", ["show", "--name-only", "--format=", sha], { cwd: repo }).trim().split("\n")).toEqual(listed);
    expect(listed).toEqual(["edited.txt"]);
  });

  it("still commits when .gitignore lists the runner's own paths (the first cloud run crashed here)", () => {
    writeFileSync(join(repo, ".gitignore"), "/.factory/\n/.factory-review-context.json\n/.claude/skills/qodo-*/\n/skills-lock.json\n");
    git("add", ".gitignore");
    git("commit", "-q", "-m", "ignore runner paths");
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    writeFileSync(join(repo, ".factory-review-context.json"), "{}\n");
    writeFileSync(join(repo, "skills-lock.json"), "{}\n");
    mkdirSync(join(repo, ".claude", "skills", "qodo-review"), { recursive: true });
    writeFileSync(join(repo, ".claude", "skills", "qodo-review", "SKILL.md"), "# skill\n");

    const sha = commitAll(repo, ["fix: x"]);

    expect(must("git", ["show", "--name-only", "--format=", sha], { cwd: repo }).trim().split("\n")).toEqual(["edited.txt"]);
  });

  // Hooks the agent could plant in its checkout, each making one of commitAll's git calls fail.
  const hook = (name: string, body: string) => writeFileSync(join(repo, ".git", "hooks", name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const head = () => must("git", ["rev-parse", "HEAD"], { cwd: repo }).trim();
  const staged = () => must("git", ["diff", "--cached", "--name-only"], { cwd: repo });

  it.each([
    // After `git add` writes the index, the runner file changes again, so `git rm --cached` refuses it.
    ["taking the runner's paths back out", "post-index-change", "echo more >> .factory-review-context.json", /git rm -r -q exited 1: .*staged content different/s],
    ["the commit", "pre-commit", "exit 1", /git commit -q -m exited 1/],
  ])("when %s fails, it throws with git's error and leaves nothing staged", (_, name, body, error) => {
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    writeFileSync(join(repo, ".factory-review-context.json"), "{}\n");
    const before = head();
    hook(name, body);

    expect(() => commitAll(repo, ["fix: x"])).toThrow(error);

    expect(head()).toBe(before);
    expect(staged()).toBe("");
    expect(readFileSync(join(repo, "edited.txt"), "utf8")).toBe("agent edit\n");
    expect(existsSync(join(repo, ".factory-review-context.json"))).toBe(true);
    // So the discardChanges that follows a failed run keeps the runner's own file.
    rmSync(join(repo, ".git", "hooks", name));
    discardChanges(repo);
    expect(existsSync(join(repo, ".factory-review-context.json"))).toBe(true);
    expect(readFileSync(join(repo, "edited.txt"), "utf8")).toBe("original\n");
  });

  it("says the checkout may still be staged when unstaging fails too", () => {
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    const before = head();
    // A lock left after `git add` makes both `git rm --cached` and `git reset` fail.
    hook("post-index-change", ": > .git/index.lock");

    expect(() => commitAll(repo, ["fix: x"])).toThrow(/git rm -r -q exited 128: .*index\.lock.*unstaging the checkout failed too/s);
    expect(head()).toBe(before);
  });
});

describe("pushCommit", () => {
  let remote: string;
  let decoy: string;
  beforeEach(() => {
    remote = join(root, "remote.git");
    decoy = join(root, "decoy.git");
    must("git", ["init", "-q", "--bare", remote]);
    must("git", ["init", "-q", "--bare", decoy]);
  });
  const refAt = (bare: string, branch: string) => run("git", ["rev-parse", "--verify", "-q", `refs/heads/${branch}`], { cwd: bare }).stdout.trim();

  it("pushes the runner's commit to the given URL without reading anything the agent could rewrite", () => {
    const objects = objectStore(repo);
    writeFileSync(join(repo, "edited.txt"), "agent edit\n");
    const sha = commitAll(repo, ["fix: x"]);
    // What the agent could have done to its checkout after the runner resolved the object store:
    // point origin elsewhere, rewrite the URL, plant a hook and an fsmonitor command.
    const leak = plantTokenProbe("push");
    const probe = join(root, "push.sh").replace(/\\/g, "/");
    must("git", ["remote", "add", "origin", decoy], { cwd: repo });
    must("git", ["config", `url.${decoy.replace(/\\/g, "/")}.insteadOf`, remote.replace(/\\/g, "/")], { cwd: repo });
    must("git", ["config", "core.fsmonitor", probe], { cwd: repo });
    writeFileSync(join(repo, ".git", "hooks", "pre-push"), `#!/bin/sh\n'${probe}'\n`, { mode: 0o755 });

    pushCommit({ objects, sha, url: remote.replace(/\\/g, "/"), branch: "agent/11-runner" });

    expect(refAt(remote, "agent/11-runner")).toBe(sha);
    expect(refAt(decoy, "agent/11-runner")).toBe("");
    expect(existsSync(leak)).toBe(false);
  });

  it("refuses a commit id that is not one", () => {
    expect(() => pushCommit({ objects: objectStore(repo), sha: "--mirror", url: remote, branch: "x" })).toThrow(/commit id/);
  });

  it("overwrites a branch only while it still holds the commit recorded before the run (lease)", { timeout: 30_000 }, () => {
    const objects = objectStore(repo);
    const url = remote.replace(/\\/g, "/");
    const first = must("git", ["rev-parse", "HEAD"], { cwd: repo }).trim();
    pushCommit({ objects, sha: first, url, branch: "agent/1-x" });
    writeFileSync(join(repo, "edited.txt"), "second\n");
    const second = commitAll(repo, ["second"]);
    git("reset", "-q", "--hard", first);
    writeFileSync(join(repo, "edited.txt"), "rebuilt\n");
    const rebuilt = commitAll(repo, ["rebuilt"]);

    // Recorded "no branch yet", but there is one now: refused.
    expect(() => pushCommit({ objects, sha: rebuilt, url, branch: "agent/1-x", lease: null })).toThrow();
    // A non-fast-forward without a lease is refused too.
    pushCommit({ objects, sha: second, url, branch: "agent/1-x" });
    expect(() => pushCommit({ objects, sha: rebuilt, url, branch: "agent/1-x" })).toThrow();
    // With the recorded value it replaces the branch.
    pushCommit({ objects, sha: rebuilt, url, branch: "agent/1-x", lease: second });
    expect(refAt(remote, "agent/1-x")).toBe(rebuilt);
  });

  it("with a parent, never brings back commits a force-push dropped while the agent worked", { timeout: 30_000 }, () => {
    const objects = objectStore(repo);
    const url = remote.replace(/\\/g, "/");
    const base = must("git", ["rev-parse", "HEAD"], { cwd: repo }).trim();
    writeFileSync(join(repo, "edited.txt"), "a person's commit\n");
    const dropped = commitAll(repo, ["a commit the person drops later"]);
    pushCommit({ objects, sha: dropped, url, branch: "feat/x" });
    // The runner checks out `dropped`; meanwhile the person force-pushes the branch back to `base`.
    writeFileSync(join(repo, "kept.txt"), "runner fix\n");
    const fix = commitAll(repo, ["fix"]);
    pushCommit({ objects, sha: base, url, branch: "feat/x", lease: dropped });

    // A plain fast-forward push would be accepted (base is an ancestor of fix) and restore `dropped`.
    expect(() => pushCommit({ objects, sha: fix, url, branch: "feat/x", parent: dropped })).toThrow();
    expect(refAt(remote, "feat/x")).toBe(base);
  });

  it("with a parent, pushes only a single commit on top of it, while the branch still holds it", { timeout: 30_000 }, () => {
    const objects = objectStore(repo);
    const url = remote.replace(/\\/g, "/");
    const base = must("git", ["rev-parse", "HEAD"], { cwd: repo }).trim();
    pushCommit({ objects, sha: base, url, branch: "feat/y" });
    writeFileSync(join(repo, "edited.txt"), "one\n");
    const one = commitAll(repo, ["one"]);
    writeFileSync(join(repo, "edited.txt"), "two\n");
    const two = commitAll(repo, ["two"]);

    expect(() => pushCommit({ objects, sha: two, url, branch: "feat/y", parent: base })).toThrow(/single commit on top of/);
    expect(() => pushCommit({ objects, sha: one, url, branch: "feat/y", parent: base, lease: base })).toThrow(/not both/);
    pushCommit({ objects, sha: one, url, branch: "feat/y", parent: base });
    expect(refAt(remote, "feat/y")).toBe(one);
  });
});

describe("releaseBranch", () => {
  const list = () => must("git", ["worktree", "list", "--porcelain"], { cwd: repo });

  it("removes the factory's own worktree that holds the branch", () => {
    git("branch", "agent/8-x");
    const owned = join(repo, ".factory", "work", "8");
    git("worktree", "add", "-q", owned, "agent/8-x");

    expect(releaseBranch(repo, "agent/8-x")).toHaveLength(1);
    expect(existsSync(owned)).toBe(false);
    expect(worktreesHolding(list(), "agent/8-x")).toEqual([]);
  });

  it("never removes a person's worktree, even to free the branch, and keeps their uncommitted work", () => {
    git("branch", "feat/mine");
    const mine = join(root, "my-worktree");
    git("worktree", "add", "-q", mine, "feat/mine");
    writeFileSync(join(mine, "edited.txt"), "work in progress\n");

    expect(() => releaseBranch(repo, "feat/mine")).toThrow(/did not create/);
    expect(readFileSync(join(mine, "edited.txt"), "utf8")).toBe("work in progress\n");
    expect(worktreesHolding(list(), "feat/mine")).toHaveLength(1);
  });

  it("forgets a worktree whose folder is already gone instead of refusing over it", () => {
    git("branch", "feat/gone");
    const gone = join(root, "gone-worktree");
    git("worktree", "add", "-q", gone, "feat/gone");
    rmSync(gone, { recursive: true, force: true });

    expect(releaseBranch(repo, "feat/gone")).toEqual([]);
    expect(worktreesHolding(list(), "feat/gone")).toEqual([]);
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

describe("worktreesHolding", () => {
  it("finds the worktree that has a branch checked out", () => {
    const porcelain = [
      "worktree C:/repo",
      "HEAD abc",
      "detached",
      "",
      "worktree C:/repo/.factory/work/8",
      "HEAD def",
      "branch refs/heads/agent/8-mcp",
      "",
      "worktree C:/repo/.factory/work/pr-11",
      "HEAD 123",
      "branch refs/heads/feat/factory-runner",
      "",
    ].join("\n");
    expect(worktreesHolding(porcelain, "agent/8-mcp")).toEqual(["C:/repo/.factory/work/8"]);
    expect(worktreesHolding(porcelain, "agent/8")).toEqual([]);
    expect(worktreesHolding(porcelain, "main")).toEqual([]);
  });
});
