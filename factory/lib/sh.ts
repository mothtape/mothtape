import { spawnSync, type SpawnSyncOptions } from "node:child_process";

export type RunResult = { code: number; stdout: string; stderr: string };

/** Runs a command without a shell. Never throws; callers decide what a non-zero exit means. */
export function run(cmd: string, args: string[], opts: SpawnSyncOptions = {}): RunResult {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === "win32" && !cmd.includes("/") && !cmd.includes("\\"),
    ...opts,
  });
  return {
    code: r.status ?? (r.error ? 127 : 1),
    stdout: String(r.stdout ?? ""),
    stderr: String(r.stderr ?? (r.error ? r.error.message : "")),
  };
}

/** Like run(), but throws with the command's stderr when it fails. */
export function must(cmd: string, args: string[], opts: SpawnSyncOptions = {}): string {
  const r = run(cmd, args, opts);
  if (r.code !== 0) {
    throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} exited ${r.code}: ${r.stderr.trim() || r.stdout.trim()}`);
  }
  return r.stdout;
}

export function json<T>(text: string): T {
  return JSON.parse(text) as T;
}
