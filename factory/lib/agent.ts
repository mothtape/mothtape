import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { withoutGitHubTokens } from "./credentials";
import { run } from "./sh";

export type AgentRun<T> = {
  ok: boolean;
  /** Final text answer. */
  result: string;
  /** Parsed structured output when a JSON schema was given. */
  structured: T | null;
  costUsd: number;
  turns: number;
  durationMs: number;
  error?: string;
};

export type AgentOptions = {
  cwd: string;
  /** Tools the agent may use. The runner keeps git and GitHub for itself. */
  allowedTools: string[];
  jsonSchema?: object;
  model?: string;
  timeoutMs?: number;
  /** Extra environment for the agent process (e.g. QODO_API_KEY). GitHub tokens are always removed. */
  env?: Record<string, string>;
};

/**
 * Tools a coding agent gets: read and edit the worktree, run the project's checks, ask Qodo
 * read-only questions. Deleting goes through git only (`git rm` for tracked files,
 * `git clean -f -- <path>` for untracked ones): git refuses any path outside the repository
 * and leaves ignored files alone, so review or ticket text cannot talk the agent into
 * deleting files elsewhere on the machine. Plain `rm` would take any path.
 */
/**
 * Qodo's Agentic Toolbox for the agent: the installed skills (Codebase Wisdom, Reviewer,
 * Review Resolver, Get Rules) and the read-only `qodo read` gateway they call. Nothing
 * here can write to Qodo or GitHub.
 */
export const QODO_TOOLS = ["Skill", "Bash(qodo read *)", "Bash(qodo --version)", "Bash(qodo whoami *)"];

export const CODING_TOOLS = [
  "Read",
  "Edit",
  "Write",
  "Glob",
  "Grep",
  "Bash(npm run *)",
  "Bash(npx vitest *)",
  "Bash(npx tsx scripts/*)",
  "Bash(git diff *)",
  "Bash(git status *)",
  "Bash(git rm *)",
  "Bash(git clean -f -- *)",
  ...QODO_TOOLS,
];

/** Tools for investigation only: no edits. */
export const READ_ONLY_TOOLS = ["Read", "Glob", "Grep", "Bash(git log *)", "Bash(git diff *)", ...QODO_TOOLS];

/** Puts the Qodo CLI's install directory first on PATH, so `qodo` resolves inside the agent's shell. */
export function withQodoOnPath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const dir = join(homedir(), ".qodo", "bin");
  const key = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  const current = env[key] ?? "";
  if (current.split(delimiter).includes(dir)) return env;
  return { ...env, [key]: current ? `${dir}${delimiter}${current}` : dir };
}

/**
 * Runs Claude Code headless. The agent never sees GitHub credentials, so it cannot
 * push, open PRs, approve or merge: the runner does all of that after the gates.
 */
export function runAgent<T = unknown>(prompt: string, opts: AgentOptions): AgentRun<T> {
  const args = [
    "-p",
    prompt,
    "--output-format",
    "json",
    "--no-session-persistence",
    "--permission-mode",
    "default",
    "--allowedTools",
    opts.allowedTools.join(","),
  ];
  if (opts.model) args.push("--model", opts.model);
  if (opts.jsonSchema) args.push("--json-schema", JSON.stringify(opts.jsonSchema));

  const env = withQodoOnPath(withoutGitHubTokens({ ...process.env, ...opts.env }));

  const started = Date.now();
  const r = run("claude", args, { cwd: opts.cwd, env, timeout: opts.timeoutMs ?? 30 * 60_000 });
  const durationMs = Date.now() - started;

  try {
    const out = JSON.parse(r.stdout) as {
      is_error: boolean;
      result: string;
      structured_output?: T;
      total_cost_usd?: number;
      num_turns?: number;
      subtype?: string;
    };
    return {
      ok: !out.is_error && r.code === 0,
      result: out.result ?? "",
      structured: out.structured_output ?? null,
      costUsd: out.total_cost_usd ?? 0,
      turns: out.num_turns ?? 0,
      durationMs,
      error: out.is_error ? out.subtype : undefined,
    };
  } catch {
    return {
      ok: false,
      result: "",
      structured: null,
      costUsd: 0,
      turns: 0,
      durationMs,
      error: (r.stderr || r.stdout || `exit ${r.code}`).slice(0, 2000),
    };
  }
}
