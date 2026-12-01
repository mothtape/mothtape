import { withoutGitHubTokens } from "./credentials";
import { must } from "./sh";

/** Paths with uncommitted changes (staged, unstaged or untracked), factory runtime files excluded. */
export function dirtyPaths(cwd: string): string[] {
  return must("git", ["status", "--porcelain"], { cwd })
    .split("\n")
    .map((l) => l.slice(3).trim())
    .filter((p) => p && !p.startsWith(".factory"));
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
  // The agent may have left hooks behind; they never see a GitHub token.
  const env = withoutGitHubTokens(process.env);
  must("git", ["reset", "--hard", "HEAD"], { cwd, env });
  must("git", ["clean", "-fd"], { cwd, env });
}
