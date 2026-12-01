import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { gitAuthEnv, withoutGitHubTokens } from "../../factory/lib/credentials";
import { must, run } from "../../factory/lib/sh";

const HEADER = "http.https://github.com/.extraheader";

describe("withoutGitHubTokens", () => {
  it("removes every GitHub token and keeps the rest", () => {
    const env = withoutGitHubTokens({ GH_TOKEN: "a", GITHUB_TOKEN: "b", FACTORY_GH_TOKEN: "c", GH_ENTERPRISE_TOKEN: "d", QODO_API_KEY: "q", PATH: "/bin" });
    expect(env).toEqual({ QODO_API_KEY: "q", PATH: "/bin" });
  });
});

describe("gitAuthEnv", () => {
  const repo = mkdtempSync(join(tmpdir(), "factory-auth-"));
  must("git", ["init", "-q"], { cwd: repo });
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  it("hands git the token for one command only: git sees it, .git/config never holds it", () => {
    const env = gitAuthEnv("s3cret", process.env);
    const seen = must("git", ["config", "--get", HEADER], { cwd: repo, env }).trim();
    expect(seen).toBe(`AUTHORIZATION: basic ${Buffer.from("x-access-token:s3cret").toString("base64")}`);
    expect(readFileSync(join(repo, ".git", "config"), "utf8")).not.toMatch(/extraheader|basic/i);
    expect(run("git", ["config", "--get", HEADER], { cwd: repo }).code).not.toBe(0);
  });

  it("keeps config entries that are already in the environment", () => {
    const env = gitAuthEnv("t", { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.x", GIT_CONFIG_VALUE_0: "y" });
    expect(env).toMatchObject({ GIT_CONFIG_COUNT: "3", GIT_CONFIG_KEY_0: "core.x", GIT_CONFIG_KEY_1: HEADER, GIT_CONFIG_KEY_2: "core.hooksPath" });
  });

  it("runs no hook the agent could have planted, so none sees the token", () => {
    const remote = join(repo, "..", `${repo.split(/[\\/]/).at(-1)}-remote.git`);
    must("git", ["init", "-q", "--bare", remote]);
    try {
      const commit = ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x"];
      must("git", commit, { cwd: repo });
      writeFileSync(join(repo, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
      expect(run("git", ["push", "-q", remote, "HEAD:refs/heads/main"], { cwd: repo }).code).not.toBe(0);
      expect(run("git", ["push", "-q", remote, "HEAD:refs/heads/main"], { cwd: repo, env: gitAuthEnv("t", process.env) }).code).toBe(0);
    } finally {
      rmSync(remote, { recursive: true, force: true });
    }
  });

  it("without a token leaves git to the machine's own credentials", () => {
    expect(gitAuthEnv(undefined, { PATH: "/bin" })).toEqual({ PATH: "/bin" });
  });
});
