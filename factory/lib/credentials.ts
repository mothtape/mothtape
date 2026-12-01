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
 * Environment for one authenticated git fetch or push. The token travels as a one-off
 * `http.extraheader` through GIT_CONFIG_* variables, so it never lands in .git/config and
 * never appears in the command line (or in the error message when the command fails).
 * The command runs no hooks: a hook in a checkout the agent edited would see the token.
 * Without a token git falls back to whatever credentials the machine already has.
 */
export function gitAuthEnv<E extends Env>(token: string | undefined, env: E): E {
  if (!token) return { ...env };
  const i = Number(env.GIT_CONFIG_COUNT ?? 0) || 0;
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    ...env,
    GIT_CONFIG_COUNT: String(i + 2),
    [`GIT_CONFIG_KEY_${i}`]: "http.https://github.com/.extraheader",
    [`GIT_CONFIG_VALUE_${i}`]: `AUTHORIZATION: basic ${basic}`,
    [`GIT_CONFIG_KEY_${i + 1}`]: "core.hooksPath",
    [`GIT_CONFIG_VALUE_${i + 1}`]: "/dev/null",
  };
}
