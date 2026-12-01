/**
 * The factory's GitHub token lives only in the runner's environment. It is never written
 * to disk (the workflow checks out with persist-credentials: false), and every process
 * that runs code the agent could have written (the agent itself, npm scripts, tests) is
 * started without it.
 */
export const GITHUB_TOKEN_VARS = ["GH_TOKEN", "GITHUB_TOKEN", "FACTORY_GH_TOKEN", "GH_ENTERPRISE_TOKEN"] as const;

type Env = Record<string, string | undefined>;

/** A copy of `env` with every GitHub token removed. */
export function withoutGitHubTokens<E extends Env>(env: E): E {
  const out: Env = { ...env };
  for (const k of GITHUB_TOKEN_VARS) delete out[k];
  return out as E;
}

/**
 * Settings that win over any config file while the token is in git's environment, so nothing
 * git reads from disk can run a command (which would inherit the token) or send the push elsewhere:
 * no hooks, no fsmonitor command, no credential helper, and https as the only transport
 * (`ext::` and friends run commands; a per-protocol setting beats `protocol.allow`, so each
 * known transport is pinned too).
 */
const HARDENED: [string, string][] = [
  ["core.hooksPath", "/dev/null"],
  ["core.fsmonitor", "false"],
  ["credential.helper", ""],
  ["protocol.allow", "never"],
  ...["ext", "file", "ssh", "git", "http"].map((p): [string, string] => [`protocol.${p}.allow`, "never"]),
  ["protocol.https.allow", "always"],
];

/**
 * Environment for one authenticated git fetch or push. The token travels as a one-off
 * `http.extraheader` through GIT_CONFIG_* variables, so it never lands in .git/config and
 * never appears in the command line (or in the error message when the command fails).
 * Global and system config are not read (the agent's code could have written ~/.gitconfig),
 * and the HARDENED settings override the repository's own config.
 * Without a token git falls back to whatever credentials the machine already has.
 */
export function gitAuthEnv<E extends Env>(token: string | undefined, env: E): E {
  if (!token) return { ...env };
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  const entries: [string, string][] = [["http.https://github.com/.extraheader", `AUTHORIZATION: basic ${basic}`], ...HARDENED];
  const out: Env = { ...env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0" };
  const start = Number(env.GIT_CONFIG_COUNT ?? 0) || 0;
  entries.forEach(([key, value], j) => {
    out[`GIT_CONFIG_KEY_${start + j}`] = key;
    out[`GIT_CONFIG_VALUE_${start + j}`] = value;
  });
  out.GIT_CONFIG_COUNT = String(start + entries.length);
  return out as E;
}
