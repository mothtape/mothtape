import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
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
    const script = readFileSync(join(ROOT, "factory", "install-qodo.sh"), "utf8");
    expect(script).toMatch(/^QODO_VERSION="\d+\.\d+\.\d+"$/m);
    expect(script).toMatch(/^QODO_SHA256="[0-9a-f]{64}"$/m);
    expect(script).toContain("sha256sum -c");
  });
});
