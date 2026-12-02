import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const INSTALLER = join(ROOT, "factory", "install-qodo.sh");
const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));

// Arnica flagged `curl https://get.qodo.ai | sh` in the factory and readiness workflows
// (CWE-506): a remote script run inside jobs that hold the factory's secrets.
describe("workflows run only pinned, verified tools", () => {
  it.each(files)("%s never pipes a download into a shell", (f) => {
    const text = readFileSync(join(WORKFLOWS, f), "utf8");
    expect(text).not.toMatch(/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/);
  });

  it.each(files)("%s installs global npm tools at an exact version", (f) => {
    const text = readFileSync(join(WORKFLOWS, f), "utf8");
    for (const m of text.matchAll(/npm (?:install|i) -g ([^\n]+)/g)) {
      for (const pkg of m[1]!.trim().split(/\s+/).filter((p) => !p.startsWith("-"))) {
        expect(pkg, `${f}: ${pkg}`).toMatch(/.@\d+\.\d+\.\d+$/);
      }
    }
  });

  it("the Qodo CLI install pins a version and a full sha256", () => {
    const script = readFileSync(INSTALLER, "utf8");
    expect(script).toMatch(/^QODO_VERSION="\d+\.\d+\.\d+"$/m);
    expect(script).toMatch(/^QODO_SHA256="[0-9a-f]{64}"$/m);
    expect(script).toContain("sha256sum");
    expect(script).toContain("shasum -a 256");
  });
});

type Step = { name?: string; run?: string; env?: Record<string, string> };
type Workflow = { env?: Record<string, string>; jobs: Record<string, { env?: Record<string, string>; steps: Step[] }> };
const factory = parse(readFileSync(join(WORKFLOWS, "factory.yml"), "utf8")) as Workflow;
const SECRET = /\$\{\{[^}]*\bsecrets\./;
const secretNames = (env: Record<string, string> = {}) => Object.keys(env).filter((k) => SECRET.test(env[k]!)).sort();

// Qodo (PR #20): with the secrets in the job's env, `npm ci` and `npm install -g --allow-scripts`
// ran package install scripts that could read every one of them.
describe("factory.yml hands its secrets only to the steps that use them", () => {
  it("no workflow-level or job-level env carries a secret", () => {
    expect(secretNames(factory.env)).toEqual([]);
    for (const [name, job] of Object.entries(factory.jobs)) expect(secretNames(job.env), `job ${name}`).toEqual([]);
  });

  it("only Identify the factory and Run one ticket get secrets, and installs get none", () => {
    const steps = Object.values(factory.jobs).flatMap((j) => j.steps);
    const withSecrets = Object.fromEntries(steps.filter((s) => secretNames(s.env).length).map((s) => [s.name, secretNames(s.env)]));
    expect(withSecrets).toEqual({
      "Identify the factory": ["QODO_API_KEY"],
      "Run one ticket": ["CLAUDE_CODE_OAUTH_TOKEN", "GH_TOKEN", "QODO_API_KEY"],
    });
    const installs = steps.filter((s) => /npm (ci|install|i)\b|install-qodo\.sh/.test(s.run ?? ""));
    expect(installs.length).toBeGreaterThanOrEqual(2);
    for (const s of installs) expect(secretNames(s.env), s.name ?? s.run).toEqual([]);
  });
});

// The text checks above only see that the pins are there. These run the installer itself
// against a fake `curl`, so a change that skips the check, makes it non-fatal, moves the file
// into place first, or runs the download (`curl | sh`, `sh file`, `node file`) fails here.
const hasShell = spawnSync("sh", ["-c", "command -v sha256sum && command -v mv"], { encoding: "utf8" }).status === 0;

/** What the fake server sends: runs as shell and as JavaScript, and leaves a marker if anything runs it. */
const PAYLOAD = [
  `":" //; touch "$HOME/payload-ran"; exit 0`,
  `process.getBuiltinModule("fs").writeFileSync(process.env.HOME + "/payload-ran", "");`,
  "",
].join("\n");

/** Logs its arguments and serves PAYLOAD to the `-o` file, or to stdout without one. */
const FAKE_CURL = `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/curl.log"
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ] && [ $# -gt 1 ]; then out="$2"; shift; fi
  shift
done
if [ -n "$out" ]; then cat "$FAKE_PAYLOAD" > "$out"; else cat "$FAKE_PAYLOAD"; fi
`;

/** Absolute path of a real tool, so a test can put it on a PATH that hides everything else. */
const realTool = (name: string) => spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();

/** macOS's shasum: the same "<hex>  -" output as sha256sum, with the algorithm as a flag. */
const fakeShasum = () => `#!/bin/sh
[ "$1" = "-a" ] && [ "$2" = "256" ] || { echo "shasum: expected -a 256, got $*" >&2; exit 2; }
shift 2
exec '${realTool("sha256sum")}' "$@"
`;

describe.skipIf(!hasShell)("install-qodo.sh, run against a fake download", () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "factory-install-")).replace(/\\/g, "/");
    mkdirSync(join(home, "fakebin"));
    writeFileSync(join(home, "fakebin", "curl"), FAKE_CURL, { mode: 0o755 });
    writeFileSync(join(home, "payload"), PAYLOAD);
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const installed = (name: string) => existsSync(join(home, ".qodo", "bin", name));
  const ran = () => existsSync(join(home, "payload-ran"));

  function install(script: string) {
    writeFileSync(join(home, "install.sh"), script);
    const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
    const env = { ...process.env, HOME: home, FAKE_PAYLOAD: `${home}/payload`, [pathKey]: `${home}/fakebin${delimiter}${process.env[pathKey] ?? ""}` };
    return spawnSync("sh", [`${home}/install.sh`], { env, encoding: "utf8" });
  }

  /** Runs the installer with a PATH holding only the fake curl, the basic tools it needs and `extra`. */
  function installWithOnly(script: string, extra: Record<string, string>) {
    const dir = `${home}/onlybin`;
    mkdirSync(dir);
    for (const t of ["cat", "chmod", "mkdir", "mv", "rm"]) {
      writeFileSync(`${dir}/${t}`, `#!/bin/sh\nexec '${realTool(t)}' "$@"\n`, { mode: 0o755 });
    }
    writeFileSync(`${dir}/curl`, FAKE_CURL, { mode: 0o755 });
    for (const [name, body] of Object.entries(extra)) writeFileSync(`${dir}/${name}`, body, { mode: 0o755 });
    writeFileSync(join(home, "install.sh"), script);
    const env = { ...process.env, HOME: home, FAKE_PAYLOAD: `${home}/payload` };
    const run = 'PATH=$(cd "$1" && pwd) && export PATH && exec /bin/sh "$2"';
    return spawnSync("sh", ["-c", run, "sh", dir, `${home}/install.sh`], { env, encoding: "utf8" });
  }

  const pinnedToPayload = (script: string) =>
    script.replace(/^QODO_SHA256="[0-9a-f]{64}"$/m, `QODO_SHA256="${createHash("sha256").update(PAYLOAD).digest("hex")}"`);

  it("installs on macOS, which has shasum and no sha256sum", () => {
    const r = installWithOnly(pinnedToPayload(readFileSync(INSTALLER, "utf8")), { shasum: fakeShasum() });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(home, ".qodo", "bin", "qodo.mjs"), "utf8")).toBe(PAYLOAD);
    expect(installed("qodo")).toBe(true);
    expect(ran()).toBe(false);
  });

  it("still refuses a mismatching download on macOS", () => {
    const r = installWithOnly(readFileSync(INSTALLER, "utf8"), { shasum: fakeShasum() });
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toMatch(/does not match the pinned sha256/);
    expect(installed("qodo.mjs")).toBe(false);
    expect(installed("qodo.mjs.download")).toBe(false);
    expect(ran()).toBe(false);
  });

  it("stops before downloading anything when neither sha256sum nor shasum exists", () => {
    const r = installWithOnly(pinnedToPayload(readFileSync(INSTALLER, "utf8")), {});
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toMatch(/neither sha256sum nor shasum/);
    expect(existsSync(join(home, "curl.log"))).toBe(false);
    expect(installed("qodo.mjs")).toBe(false);
    expect(installed("qodo")).toBe(false);
  });

  it("refuses a download whose checker fails, even when the download is right", () => {
    writeFileSync(join(home, "fakebin", "sha256sum"), "#!/bin/sh\necho 'sha256sum: crashed' >&2\nexit 1\n", { mode: 0o755 });
    const r = install(pinnedToPayload(readFileSync(INSTALLER, "utf8")));
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toMatch(/does not match the pinned sha256/);
    expect(installed("qodo.mjs")).toBe(false);
    expect(installed("qodo")).toBe(false);
    expect(installed("qodo.mjs.download")).toBe(false);
    expect(ran()).toBe(false);
  });

  it("refuses a download that does not match the pinned sha256, and never runs or installs it", () => {
    const r = install(readFileSync(INSTALLER, "utf8"));
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toMatch(/does not match the pinned sha256/);
    expect(installed("qodo.mjs")).toBe(false);
    expect(installed("qodo")).toBe(false);
    expect(installed("qodo.mjs.download")).toBe(false);
    expect(ran()).toBe(false);
  });

  it("installs a matching download of the pinned version over https, without running it", () => {
    const script = readFileSync(INSTALLER, "utf8");
    const version = /^QODO_VERSION="([^"]+)"$/m.exec(script)![1]!;
    const sha = createHash("sha256").update(PAYLOAD).digest("hex");
    const r = install(script.replace(/^QODO_SHA256="[0-9a-f]{64}"$/m, `QODO_SHA256="${sha}"`));
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(home, ".qodo", "bin", "qodo.mjs"), "utf8")).toBe(PAYLOAD);
    expect(installed("qodo")).toBe(true);
    expect(ran()).toBe(false);

    const calls = readFileSync(join(home, "curl.log"), "utf8").trim().split("\n");
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c).toContain("--proto =https");
      expect(c).toContain(`https://get.qodo.ai/releases/${version}/`);
    }
  });
});

/** Answers `qodo read whoami` and `qodo tools help` with the exit codes the test asks for. */
const FAKE_QODO = `#!/bin/sh
case "$*" in
  "read whoami"*) exit "$WHOAMI_EXIT" ;;
  "tools help"*) echo "catalog unavailable" >&2; exit "$TOOLS_EXIT" ;;
esac
exit 99
`;

// The catalog warm-up is a guess at the first cloud run's "unknown option '--query'"; the runner
// already retries the lookup and reports a failed one. Qodo (PR #20) flagged that the warm-up
// alone could stop every ticket run, so it may fail only with a warning.
describe.skipIf(!hasShell)("the Identify the factory step, run against a fake qodo", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "factory-identify-")).replace(/\\/g, "/");
    mkdirSync(join(dir, "fakebin"));
    writeFileSync(join(dir, "fakebin", "qodo"), FAKE_QODO, { mode: 0o755 });
    writeFileSync(join(dir, "fakebin", "git"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function identify(whoamiExit: number, toolsExit: number) {
    const step = Object.values(factory.jobs).flatMap((j) => j.steps).find((s) => s.name === "Identify the factory");
    writeFileSync(join(dir, "step.sh"), step!.run!);
    const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
    const env = { ...process.env, WHOAMI_EXIT: String(whoamiExit), TOOLS_EXIT: String(toolsExit), [pathKey]: `${dir}/fakebin${delimiter}${process.env[pathKey] ?? ""}` };
    // Actions runs `bash -e`: any failing command not tested by an `if` ends the step.
    return spawnSync("sh", ["-e", `${dir}/step.sh`], { cwd: dir, env, encoding: "utf8" });
  }

  it("goes on with a warning that says why when only the catalog warm-up fails", () => {
    const r = identify(0, 1);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/::warning::qodo tools help failed, so the Qodo tool catalog was not warmed up/);
  });

  it("stops before the run when the factory cannot identify itself to Qodo", () => {
    expect(identify(1, 0).status).not.toBe(0);
  });

  it("passes quietly when both calls work", () => {
    const r = identify(0, 0);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("::warning::");
  });
});
