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

/** Tools a coding agent gets: read and edit the worktree, run the project's checks, ask Qodo read-only questions. */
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
  "Bash(rm *)",
  "Bash(qodo read *)",
];

/** Tools for investigation only: no edits. */
export const READ_ONLY_TOOLS = ["Read", "Glob", "Grep", "Bash(git log *)", "Bash(git diff *)", "Bash(qodo read *)"];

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

  const env: NodeJS.ProcessEnv = { ...process.env, ...opts.env };
  for (const k of ["GH_TOKEN", "GITHUB_TOKEN", "FACTORY_GH_TOKEN", "GH_ENTERPRISE_TOKEN"]) delete env[k];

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
