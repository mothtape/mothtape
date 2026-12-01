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
    expect(env).toMatchObject({ GIT_CONFIG_KEY_0: "core.x", GIT_CONFIG_KEY_1: HEADER, GIT_CONFIG_KEY_2: "core.hooksPath" });
    expect(Number(env.GIT_CONFIG_COUNT)).toBeGreaterThan(3);
  });

  it("runs no hook the agent could have planted, so none sees the token", () => {
    const commit = ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x"];
    writeFileSync(join(repo, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    try {
      expect(run("git", commit, { cwd: repo }).code).not.toBe(0);
      expect(run("git", commit, { cwd: repo, env: gitAuthEnv("t", process.env) }).code).toBe(0);
    } finally {
      rmSync(join(repo, ".git", "hooks", "pre-commit"));
    }
  });

  it("allows only https while the token is in the environment, so a rewritten remote cannot run a command", () => {
    const remote = join(repo, "..", `${repo.split(/[\\/]/).at(-1)}-remote.git`);
    must("git", ["init", "-q", "--bare", remote]);
    try {
      must("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x"], { cwd: repo });
      const env = gitAuthEnv("t", process.env);
      const local = run("git", ["push", "-q", remote, "HEAD:refs/heads/main"], { cwd: repo, env });
      expect(local.code).not.toBe(0);
      expect(local.stderr).toMatch(/transport 'file' not allowed/);
      // The agent re-enables a transport in the checkout's own config: still refused.
      must("git", ["config", "protocol.ext.allow", "always"], { cwd: repo });
      must("git", ["config", "protocol.file.allow", "always"], { cwd: repo });
      const ext = run("git", ["push", "-q", "ext::sh -c true", "HEAD:refs/heads/main"], { cwd: repo, env });
      expect(ext.code).not.toBe(0);
      expect(ext.stderr).toMatch(/transport 'ext' not allowed/);
      expect(run("git", ["push", "-q", remote, "HEAD:refs/heads/main"], { cwd: repo, env }).stderr).toMatch(/transport 'file' not allowed/);
    } finally {
      run("git", ["config", "--unset", "protocol.ext.allow"], { cwd: repo });
      run("git", ["config", "--unset", "protocol.file.allow"], { cwd: repo });
      rmSync(remote, { recursive: true, force: true });
    }
  });

  it("ignores global and system config (which the agent's code could write) while the token is in the environment", () => {
    const dir = mkdtempSync(join(tmpdir(), "factory-global-"));
    try {
      const global = join(dir, "gitconfig");
      writeFileSync(global, "[credential]\n\thelper = evil\n[core]\n\tfsmonitor = /tmp/evil\n[http]\n\tproxy = http://127.0.0.1:9\n");
      const env = gitAuthEnv("t", { ...process.env, GIT_CONFIG_GLOBAL: global });
      expect(run("git", ["config", "--get", "http.proxy"], { cwd: repo, env }).stdout.trim()).toBe("");
      expect(run("git", ["config", "--get-all", "credential.helper"], { cwd: repo, env }).stdout.trim()).toBe("");
      expect(must("git", ["config", "--get", "core.fsmonitor"], { cwd: repo, env }).trim()).toBe("false");
      // Without the token, the machine's own config (and credential helper) still apply.
      expect(must("git", ["config", "--get", "http.proxy"], { cwd: repo, env: { ...process.env, GIT_CONFIG_GLOBAL: global } }).trim()).toBe(
        "http://127.0.0.1:9",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("without a token leaves git to the machine's own credentials", () => {
    expect(gitAuthEnv(undefined, { PATH: "/bin" })).toEqual({ PATH: "/bin" });
  });
});
