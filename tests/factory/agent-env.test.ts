import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import { CODING_TOOLS, READ_ONLY_TOOLS, withQodoOnPath } from "../../factory/lib/agent";

const QODO_BIN = join(homedir(), ".qodo", "bin");
const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

describe("the agent's access to Qodo", () => {
  it("puts the Qodo CLI first on PATH, whatever the variable is called", () => {
    expect(withQodoOnPath(env({ PATH: "/usr/bin" })).PATH).toBe(`${QODO_BIN}${delimiter}/usr/bin`);
    expect(withQodoOnPath(env({ Path: "C:\Windows" })).Path).toBe(`${QODO_BIN}${delimiter}C:\Windows`);
  });

  it("does not add the directory twice", () => {
    const once = withQodoOnPath(env({ PATH: "/usr/bin" }));
    expect(withQodoOnPath(once).PATH).toBe(once.PATH);
  });

  it("gives both agents the skills and read-only Qodo, never a Qodo write command", () => {
    for (const tools of [CODING_TOOLS, READ_ONLY_TOOLS]) {
      expect(tools).toContain("Skill");
      expect(tools).toContain("Bash(qodo read *)");
      expect(tools.some((t) => /qodo (rules|pr-review-session|review)\b/.test(t))).toBe(false);
    }
  });
});
