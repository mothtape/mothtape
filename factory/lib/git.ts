import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gitAuthEnv, withoutGitHubTokens } from "./credentials";
import { QODO_SKILLS } from "./qodo";
import { must, run, type RunResult } from "./sh";

/**
 * Git on the local checkout, never with a GitHub token. After the agent ran, the checkout's
 * config, hooks and even its `.git` link may be the agent's: `git status` alone runs a
 * planted `core.fsmonitor` command, which would see every variable in git's environment.
 */
export function localGit(cwd: string, args: string[]): string {
  return must("git", args, { cwd, env: withoutGitHubTokens(process.env) });
}

/** Like localGit, but returns the result instead of throwing. */
export function tryLocalGit(cwd: string, args: string[]): RunResult {
  return run("git", args, { cwd, env: withoutGitHubTokens(process.env) });
}

/**
 * Files the runner itself writes into a checkout. They never count as changes and never go
 * into a commit. Exact paths, not a prefix: a person's own `.factory-notes.md` is a change.
 */
/**
 * Files the runner itself puts in a checkout: its review context, its run folder, and the Qodo
 * skills it installs for the agent (plus the installer's lock file). They are never part of
 * the work, so they are never committed, listed as dirty or cleaned away, whether or not the
 * branch's .gitignore knows about them (a branch cut from an older main may not).
 */
export const RUNNER_PATHS: readonly string[] = [
  ".factory-review-context.json",
  ".factory",
  ...QODO_SKILLS.map((name) => `.claude/skills/${name}`),
  "skills-lock.json",
];

const isRunnerPath = (p: string) => RUNNER_PATHS.some((r) => p === r || p.startsWith(`${r}/`));

/**
 * Paths with uncommitted changes (staged, unstaged or untracked, both sides of a rename):
 * exactly what commitAll would commit.
 */
export function dirtyPaths(cwd: string): string[] {
  // -z: paths come raw (no quoting of spaces or non-ASCII), each followed by NUL;
  // a rename or copy is followed by its original path as one more field.
  const fields = localGit(cwd, ["status", "--porcelain", "-z", "--untracked-files=all"]).split("\0");
  const paths: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i]!;
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2)) && fields[i + 1]) paths.push(fields[++i]!);
  }
  return paths.filter((p) => !isRunnerPath(p));
}

/**
 * --in-place works in a person's own checkout. It only starts from a clean tree, so every
 * change it later commits or discards is one the factory made, never the person's work.
 */
export function assertClean(cwd: string): void {
  const dirty = dirtyPaths(cwd);
  if (dirty.length) {
    throw new Error(
      `--in-place needs a clean working tree, but ${cwd} has uncommitted changes (${dirty.slice(0, 10).join(", ")}). ` +
        "Commit or stash them, or run without --in-place.",
    );
  }
}

/**
 * Drops every change since HEAD: edits, staged changes (such as a `git rm` the agent ran)
 * and untracked files. Ignored files (node_modules, .env, .factory) stay.
 */
export function discardChanges(cwd: string): void {
  localGit(cwd, ["reset", "--hard", "HEAD"]);
  localGit(cwd, ["clean", "-fd", ...RUNNER_PATHS.flatMap((p) => ["-e", p])]);
}

const COMMIT_ID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/**
 * Commits every change dirtyPaths lists (the runner's own files stay out) and returns the commit id.
 * When it cannot, it throws with git's error and leaves nothing staged, so the caller finds the
 * checkout as it was: a later discardChanges (`reset --hard`) would delete staged runner files.
 */
export function commitAll(cwd: string, messages: string[]): string {
  // Stage everything, then take the runner's own paths back out. Excluding them in the
  // pathspec instead makes `git add` fail as soon as .gitignore lists one of them ("The
  // following paths are ignored"), which crashed the first cloud run (#19).
  localGit(cwd, ["add", "-A", "--", "."]);
  try {
    localGit(cwd, ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", ...RUNNER_PATHS]);
    localGit(cwd, ["commit", "-q", ...messages.flatMap((m) => ["-m", m])]);
  } catch (e) {
    const failure = e instanceof Error ? e.message : String(e);
    const unstage = tryLocalGit(cwd, ["reset", "-q"]);
    if (unstage.code !== 0) {
      throw new Error(`${failure}; unstaging the checkout failed too, so it may still have staged changes: ${unstage.stderr.trim() || `exit ${unstage.code}`}`);
    }
    throw new Error(`${failure} (nothing was committed; the changes are left unstaged)`);
  }
  const sha = localGit(cwd, ["rev-parse", "HEAD"]).trim();
  if (!COMMIT_ID.test(sha)) throw new Error(`git rev-parse HEAD did not return a commit id: ${sha.slice(0, 80)}`);
  return sha;
}

/**
 * The checkout's object store, as an absolute path. Resolve it before the agent runs: later
 * the agent may have pointed the checkout's `.git` link somewhere else.
 */
export function objectStore(cwd: string): string {
  return resolve(cwd, localGit(cwd, ["rev-parse", "--git-common-dir"]).trim(), "objects");
}

/** The commit a branch had in this checkout's remote-tracking refs, or null when there is none. */
export function trackedCommit(cwd: string, branch: string): string | null {
  const r = tryLocalGit(cwd, ["rev-parse", "--verify", "-q", `refs/remotes/origin/${branch}^{commit}`]);
  return r.code === 0 ? r.stdout.trim() : null;
}

/** Fetches `branch` from `url` into refs/remotes/origin/<branch>. Run it before the agent works in `cwd`. */
export function fetchBranch(cwd: string, url: string, branch: string, token?: string): void {
  must("git", ["fetch", "-q", url, `+refs/heads/${branch}:refs/remotes/origin/${branch}`], {
    cwd,
    env: gitAuthEnv(token, withoutGitHubTokens(process.env)),
  });
}

export type PushOptions = {
  /** Object store resolved before the agent ran (objectStore). */
  objects: string;
  /** The commit the runner made. */
  sha: string;
  /** Where to push, named by the runner, never read from the checkout's remotes. */
  url: string;
  branch: string;
  token?: string;
  /**
   * Omitted: fast-forward only. Otherwise the commit the branch must still hold for the push
   * to replace it (null: the branch must not exist yet).
   */
  lease?: string | null;
  /**
   * The branch head the runner's checkout started from. Set: `sha` must be a single commit on
   * top of it, and the remote branch must still hold exactly it. Fast-forward alone is not
   * enough: when a person force-pushes to drop commits, the branch they rewound to is still
   * an ancestor of the runner's commit, and a fast-forward push would bring the dropped
   * commits back.
   */
  parent?: string;
};

/**
 * Pushes the runner's commit with the token from a new, empty git directory that only borrows
 * the object store. Nothing the agent could have written (the checkout's config, remotes, URL
 * rewrites, hooks, fsmonitor, its `.git` link) is read while the token is in git's environment.
 */
export function pushCommit(opts: PushOptions): void {
  if (!COMMIT_ID.test(opts.sha)) throw new Error(`refusing to push: "${opts.sha.slice(0, 80)}" is not a commit id`);
  if (opts.parent !== undefined && opts.lease !== undefined) throw new Error("refusing to push: give a lease or a parent, not both");
  if (opts.parent !== undefined && !COMMIT_ID.test(opts.parent)) {
    throw new Error(`refusing to push: parent "${opts.parent.slice(0, 80)}" is not a commit id`);
  }
  const gitDir = mkdtempSync(join(tmpdir(), "factory-push-"));
  try {
    const plain = withoutGitHubTokens(process.env);
    must("git", ["init", "-q", "--bare", "--template=", gitDir], { cwd: gitDir, env: plain });
    const args = [`--git-dir=${gitDir}`, "push", "-q"];
    if (opts.parent !== undefined) {
      // Read from the borrowed object store in the empty git directory, still without the token.
      const parents = must("git", [`--git-dir=${gitDir}`, "rev-parse", `${opts.sha}^@`], {
        cwd: gitDir,
        env: { ...plain, GIT_ALTERNATE_OBJECT_DIRECTORIES: opts.objects },
      })
        .split(/\s+/)
        .filter(Boolean);
      if (parents.length !== 1 || parents[0] !== opts.parent) {
        throw new Error(`refusing to push: ${opts.sha.slice(0, 7)} is not a single commit on top of ${opts.parent.slice(0, 7)}, the head the run started from`);
      }
      args.push(`--force-with-lease=refs/heads/${opts.branch}:${opts.parent}`);
    } else if (opts.lease !== undefined) {
      args.push(`--force-with-lease=refs/heads/${opts.branch}:${opts.lease ?? ""}`);
    }
    args.push(opts.url, `${opts.sha}:refs/heads/${opts.branch}`);
    must("git", args, { cwd: gitDir, env: { ...gitAuthEnv(opts.token, plain), GIT_ALTERNATE_OBJECT_DIRECTORIES: opts.objects } });
  } finally {
    rmSync(gitDir, { recursive: true, force: true });
  }
}

/** Paths of the worktrees that have `branch` checked out, from `git worktree list --porcelain`. */
export function worktreesHolding(porcelain: string, branch: string): string[] {
  const out: string[] = [];
  let path: string | null = null;
  for (const line of porcelain.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) path = line.slice("worktree ".length);
    else if (line === `branch refs/heads/${branch}` && path) out.push(path);
    else if (line === "") path = null;
  }
  return out;
}

/**
 * A path in comparable form: symlinks and short names resolved while it exists, forward
 * slashes, no trailing slash, case-folded where the file system is.
 */
const comparable = (p: string) => {
  let s = resolve(p);
  try {
    s = realpathSync.native(s);
  } catch {
    // Already gone: compare it as written.
  }
  s = s.replace(/\\/g, "/").replace(/\/+$/, "");
  return process.platform === "win32" ? s.toLowerCase() : s;
};

/**
 * Removes the factory's own worktrees (under `<root>/.factory/work/`, where runs create them;
 * other than `keep`) that have `branch` checked out, so a new worktree for the same branch can
 * be created. A finished run leaves its worktree behind; without this the Review Resolver could
 * not check out that run's branch. A worktree anywhere else is a person's, maybe with
 * uncommitted work: the factory never removes it and refuses to go on instead.
 */
export function releaseBranch(root: string, branch: string, keep?: string): string[] {
  const owned = `${comparable(root)}/.factory/work/`;
  // Forget worktrees whose folder is already gone, so only real checkouts are judged below.
  tryLocalGit(root, ["worktree", "prune"]);
  const holders = worktreesHolding(localGit(root, ["worktree", "list", "--porcelain"]), branch).filter(
    (p) => !keep || comparable(p) !== comparable(keep),
  );
  const foreign = holders.filter((p) => !comparable(p).startsWith(owned));
  if (foreign.length) {
    throw new Error(
      `${branch} is checked out in ${foreign.join(", ")}, a worktree the factory did not create. ` +
        "The factory never removes someone's worktree: switch it to another branch or remove it, then run again.",
    );
  }
  for (const p of holders) tryLocalGit(root, ["worktree", "remove", "--force", p]);
  tryLocalGit(root, ["worktree", "prune"]);
  return holders;
}

