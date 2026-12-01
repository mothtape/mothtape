import { describe, expect, it } from "vitest";
import { run } from "../../factory/lib/sh";

describe("run", () => {
  it("passes a multi-line argument to the program intact", () => {
    const text = 'line one\nline two with "quotes" & an ampersand\nline three';
    const r = run(process.execPath, ["-e", "process.stdout.write(process.argv[1])", text]);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(text);
  });

  it("reports a missing program instead of throwing", () => {
    const r = run("definitely-not-a-real-program-xyz", []);
    expect(r.code).not.toBe(0);
  });
});
