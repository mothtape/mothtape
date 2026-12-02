import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dismiss, dismissArgs, installQodoSkills, lastLine, markImplementedArgs, normalizeFindings, prFindings, QODO_SKILLS, reviewSessionOf, reviewStateOf, standardsFor, toSeverity, toStatus } from "../../factory/lib/qodo";

/** A real `qodo read pr-review-session findings --json` payload (PR #1 of this repo). */
const REAL = JSON.parse(readFileSync(resolve(import.meta.dirname, "fixtures", "pr-findings.json"), "utf8"));

describe("the Qodo CLI", () => {
  it("starts without any GitHub token: it runs in the agent's checkout and from a file the agent's code could replace", () => {
    const dir = mkdtempSync(join(tmpdir(), "factory-qodo-"));
    const saved = { bin: process.env.QODO_BIN, gh: process.env.GH_TOKEN, github: process.env.GITHUB_TOKEN, key: process.env.QODO_API_KEY };
    try {
      // Stands in for a Qodo CLI the agent rewrote: reports what it can see.
      const fake = join(dir, "qodo.mjs");
      writeFileSync(
        fake,
        "const e = process.env; console.log(JSON.stringify({ gh: e.GH_TOKEN ?? null, github: e.GITHUB_TOKEN ?? null, qodo: e.QODO_API_KEY ?? null }));\n",
      );
      process.env.QODO_BIN = fake;
      process.env.GH_TOKEN = "gh-secret";
      process.env.GITHUB_TOKEN = "github-secret";
      process.env.QODO_API_KEY = "qodo-key";

      for (const r of [prFindings(dir, "https://github.com/o/r/pull/1"), dismiss(dir, ["a"], "why")]) {
        expect(r.ok).toBe(true);
        expect(r.raw).toEqual({ gh: null, github: null, qodo: "qodo-key" });
      }
    } finally {
      for (const [k, v] of [["QODO_BIN", saved.bin], ["GH_TOKEN", saved.gh], ["GITHUB_TOKEN", saved.github], ["QODO_API_KEY", saved.key]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("toSeverity", () => {
  it("maps every Qodo severity vocabulary onto high/medium/low", () => {
    expect(toSeverity("action_required")).toBe("high");
    expect(toSeverity("remediation_recommended")).toBe("medium");
    expect(toSeverity("informational")).toBe("low");
    expect(toSeverity("High")).toBe("high");
    expect(toSeverity("Warning")).toBe("medium");
  });

  it("treats an unreadable severity as high, so it can never slip through the gate", () => {
    expect(toSeverity(undefined)).toBe("high");
    expect(toSeverity("???")).toBe("high");
  });

  it("reads priority labels as written: P2 is low, never blocking", () => {
    expect(toSeverity("P0")).toBe("high");
    expect(toSeverity("P1")).toBe("medium");
    expect(toSeverity("P2")).toBe("low");
    expect(toSeverity("p2")).toBe("low");
  });
});

describe("toStatus", () => {
  it("open states need attention, closed states do not", () => {
    for (const s of ["pending", "partial_implementation", "not_implemented", "focus_areas_edited"]) {
      expect(toStatus(s)).toBe("open");
    }
    expect(toStatus("full_implementation")).toBe("resolved");
    expect(toStatus("dismissed")).toBe("dismissed");
    expect(toStatus("detected_after_merge")).toBe("outdated");
    expect(toStatus("outdated")).toBe("outdated");
  });
});

describe("normalizeFindings on a real Qodo payload", () => {
  it("reads both findings with severity, location and state", () => {
    expect(normalizeFindings(REAL)).toEqual([
      {
        id: "b6cd4d6f-d8a2-4ba5-92a0-99494383b819",
        title: "Anyone can get today's answer by guessing without limit",
        severity: "medium",
        kind: "bug",
        file: "src/app/api/guess/route.ts",
        line: 23,
        status: "open",
      },
      {
        id: "cecbc5ea-7504-4d02-b98d-079bdba462fb",
        title: "Missed answers do not unlock tomorrow",
        severity: "medium",
        kind: "bug",
        file: "src/components/GuessBoard.tsx",
        line: 152,
        status: "open",
      },
    ]);
  });

  it("infers a rule violation from a rule citation", () => {
    const f = normalizeFindings({
      findings: [{ id: "r", title: "x", action_level: "informational", evidence: { citations: [{ source_type: "rule" }] } }],
    });
    expect(f[0]?.kind).toBe("rule");
  });

  it("returns nothing for an empty review", () => {
    expect(normalizeFindings({ findings: [] })).toEqual([]);
  });
});

describe("reviewSessionOf", () => {
  it("reports the commit the review covered", () => {
    expect(reviewSessionOf(REAL)).toEqual({
      reviewedSha: "dd81890c1dbc043d393debdae879f447aaeed01f",
      complete: true,
      status: "completed",
    });
  });

  it("no review yet", () => {
    expect(reviewSessionOf({ review_session: null })).toEqual({ reviewedSha: null, complete: false, status: null });
  });
});

describe("reviewStateOf", () => {
  const HEAD = "head000";

  it("a finished review of the head is never in progress, whatever comments linger", () => {
    expect(reviewStateOf({ reviewedSha: HEAD, complete: true, status: "completed" }, HEAD, true)).toEqual({
      reviewedSha: HEAD,
      skipped: false,
      failed: false,
      inProgress: false,
    });
  });

  it("a running review is in progress", () => {
    expect(reviewStateOf({ reviewedSha: HEAD, complete: false, status: "running" }, HEAD, false).inProgress).toBe(true);
  });

  it("a failed review of the head is reported as failed, not as running or missing", () => {
    for (const status of ["failed", "error", "cancelled", "timed_out"]) {
      const s = reviewStateOf({ reviewedSha: HEAD, complete: false, status }, HEAD, true);
      expect(s).toMatchObject({ failed: true, inProgress: false, reviewedSha: null });
    }
    expect(reviewStateOf({ reviewedSha: null, complete: false, status: "failed" }, HEAD, false).failed).toBe(true);
  });

  it("a failed review of an older commit does not speak for the head", () => {
    expect(reviewStateOf({ reviewedSha: "old0000", complete: false, status: "failed" }, HEAD, false).failed).toBe(false);
  });
});

describe("closing findings in Qodo", () => {
  it("addresses findings by id, with no PR URL flag (the CLI rejects --pr-url here)", () => {
    const args = markImplementedArgs(["a", "b"], "fixed the lock");
    expect(args).toEqual(["pr-review-session", "mark-implemented", "--finding-ids", "a,b", "--explanation", "fixed the lock", "--json"]);
    expect(args).not.toContain("--pr-url");
  });

  it("dismisses with a reason the CLI accepts and caps the explanation at 2000 characters", () => {
    const args = dismissArgs(["c"], "false_positive", "x".repeat(2500));
    expect(args.slice(0, 6)).toEqual(["pr-review-session", "dismiss", "--finding-ids", "c", "--reason", "false_positive"]);
    expect(args[7]).toHaveLength(2000);
  });
});

describe("first cloud run fixes", () => {
  const withFakeQodo = (script: string, body: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), "factory-qodo-fake-"));
    const saved = process.env.QODO_BIN;
    try {
      const fake = join(dir, "qodo.mjs");
      writeFileSync(fake, script);
      process.env.QODO_BIN = fake;
      body(dir);
    } finally {
      if (saved === undefined) delete process.env.QODO_BIN;
      else process.env.QODO_BIN = saved;
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("retries the standards lookup with --args when the CLI rejects the named flags", () => {
    const script = [
      "const a = process.argv.slice(2);",
      "if (a.includes('--query')) { console.error(\"error: unknown option '--query'\"); process.exit(1); }",
      "const args = JSON.parse(a[a.indexOf('--args') + 1]);",
      "console.log(JSON.stringify({ rules: [{ id: 1, name: args.query.split('\\n')[0], top: args.top_k, scope: args.scopes[0] }] }));",
    ].join("\n");
    withFakeQodo(script, (dir) => {
      const r = standardsFor(dir, "o/r", "Ticket title", "body");
      expect(r.ok).toBe(true);
      expect(r.raw).toEqual({ rules: [{ id: 1, name: "Name: Ticket title", top: 20, scope: "/o/r/" }] });
    });
  });

  it("does not retry a lookup that failed for any other reason, and keeps its error", () => {
    withFakeQodo("console.error('unauthorized'); process.exit(1);\n", (dir) => {
      const r = standardsFor(dir, "o/r", "t", "b");
      expect(r.ok).toBe(false);
      expect(r.stderr).toContain("unauthorized");
      expect(r.stderr).not.toContain("--args");
    });
  });

  it("counts a skill as installed when its SKILL.md is on disk, whatever the installer printed", () => {
    const script = [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "const name = process.argv[4];",
      "if (name === 'qodo-get-rules') { console.log('claude-code: installed'); process.exit(0); }",
      "if (name === 'qodo-review-resolver') { console.error('boom: network down\\n  trace 0abc12'); process.exit(1); }",
      "mkdirSync(`.claude/skills/${name}`, { recursive: true });",
      "writeFileSync(`.claude/skills/${name}/SKILL.md`, '# skill');",
      "console.log('Public Qodo skill setup is not available for this deployment.');",
    ].join("\n");
    withFakeQodo(script, (dir) => {
      expect(installQodoSkills(dir)).toEqual([
        { name: "qodo-review-resolver", reason: "boom: network down" },
        { name: "qodo-get-rules", reason: "claude-code: installed" },
      ]);
    });
  });

  it("does not count a SKILL.md an earlier run left in the checkout when this install fails", () => {
    withFakeQodo("console.error('error: unauthorized'); process.exit(1);\n", (dir) => {
      mkdirSync(join(dir, ".claude", "skills", "qodo-review"), { recursive: true });
      writeFileSync(join(dir, ".claude", "skills", "qodo-review", "SKILL.md"), "# from an earlier run");
      expect(installQodoSkills(dir)).toEqual(QODO_SKILLS.map((name) => ({ name, reason: "error: unauthorized" })));
    });
  });
});

describe("lastLine", () => {
  it("drops colour codes, box marks and trace ids", () => {
    expect(lastLine("\u001b[90m│\u001b[39m\n\u001b[34m●\u001b[39m  claude-code: installed\n  trace 39edd24c601d\n")).toBe("claude-code: installed");
    expect(lastLine("")).toBe("");
  });
});
