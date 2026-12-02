/**
 * The Mothtape factory runner.
 *
 *   tsx factory/cli.ts pick                     print the next ticket the factory would take
 *   tsx factory/cli.ts run [--issue N] [--in-place]
 *                                               take a ticket from intake to an open, gated PR
 *   tsx factory/cli.ts readiness --pr N [--post]
 *                                               route a PR: wait / fix / human / eligible
 *   tsx factory/cli.ts resolve --pr N [--in-place] [--decisions file.md]
 *                                               Review Resolver loop on the PR's open Qodo findings
 *   tsx factory/cli.ts ci --pr N [--in-place] [--decisions file.md]
 *                                               triage a failed required check from its job log
 *
 * The coding agent edits files and runs checks. Everything that leaves the machine
 * (commits, pushes, PRs, labels, comments) is done here, after the gates.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { CODING_TOOLS, READ_ONLY_TOOLS, runAgent } from "./lib/agent";
import { failedRequiredJobs, jobLog, logExcerpt, rerunFailed } from "./lib/ci";
import { withoutGitHubTokens } from "./lib/credentials";
import { criteriaProblems, evaluateLocalGate, findingKey, loadPolicy, planResolution, type LocalGateResult } from "./lib/gate";
import { assertClean, commitAll, dirtyPaths, discardChanges, fetchBranch, localGit, objectStore, pushCommit, releaseBranch, trackedCommit, tryLocalGit } from "./lib/git";
import * as gh from "./lib/github";
import { dismiss, installQodoSkills, localReview, markImplemented, normalizeFindings, prFindings, reviewSessionOf, reviewStateOf, standardsFor } from "./lib/qodo";
import { assessReadiness, FORK_REASON, type Readiness } from "./lib/readiness";
import { must, run } from "./lib/sh";
import { acceptanceCriteria, prompt, pullContext, slugify, ticketText } from "./lib/template";
import type { Finding, GatePolicy, Triage } from "./lib/types";

const ROOT = resolve(import.meta.dirname, "..");
const RUNS_DIR = join(ROOT, ".factory", "runs");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const log = (...a: unknown[]) => console.log(`[factory ${new Date().toISOString().slice(11, 19)}]`, ...a);
const runUrl = () =>
  process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : "a local run";

// ---------------------------------------------------------------- intake

type Intake = { ok: true; issue: gh.Issue } | { ok: false; issue: gh.Issue; reason: string };

function intake(issue: gh.Issue): Intake {
  if (issue.state !== "OPEN") return { ok: false, issue, reason: "the ticket is closed" };
  if (!issue.labels.some((l) => l.name === gh.LABELS.ready)) {
    return { ok: false, issue, reason: `the ticket does not carry the \`${gh.LABELS.ready}\` label` };
  }
  // The label that is on the ticket now must have been added by a maintainer.
  const labeler = gh.labeledBy(issue.number, gh.LABELS.ready);
  if (!labeler || !gh.canWrite(labeler)) {
    return { ok: false, issue, reason: `the \`${gh.LABELS.ready}\` label must be added by a maintainer (was: ${labeler ?? "nobody"})` };
  }
  if (acceptanceCriteria(issue.body).length === 0) {
    return { ok: false, issue, reason: "the ticket has no acceptance criteria, so there is nothing to verify the work against" };
  }
  return { ok: true, issue };
}

function pick(): gh.Issue | null {
  for (const issue of gh.listReadyIssues()) {
    const names = issue.labels.map((l) => l.name);
    if (names.includes(gh.LABELS.working) || names.includes(gh.LABELS.needsHelp)) continue;
    return issue;
  }
  return null;
}

// ---------------------------------------------------------------- run record

type Round = {
  round: number;
  checks: "pass" | "fail";
  findings: Finding[];
  gate: LocalGateResult["status"];
  triage: Triage[];
  agentCostUsd: number;
};

type RunRecord = {
  issue: number;
  branch: string;
  startedAt: string;
  finishedAt?: string;
  outcome?: "pr-opened" | "needs-help" | "rejected-at-intake";
  reason?: string;
  standards: string[];
  /** Set when the Qodo standards lookup failed, so the agent worked without them. */
  standardsError?: string;
  /** Qodo skills that could not be installed for the agent; empty means it had the full toolbox. */
  qodoSkillsMissing?: string[];
  /** Why each missing skill failed: the installer's last line. */
  qodoSkillsErrors?: string[];
  plan?: string;
  criteria: { criterion: string; evidence: string; met: boolean }[];
  rounds: Round[];
  pr?: string;
  costUsd: number;
  runUrl: string;
};

function saveRecord(rec: RunRecord): string {
  mkdirSync(RUNS_DIR, { recursive: true });
  const file = join(RUNS_DIR, `${rec.startedAt.replace(/[:.]/g, "-")}-issue-${rec.issue}.json`);
  writeFileSync(file, JSON.stringify(rec, null, 2));
  return file;
}

function stopForHelp(rec: RunRecord, reason: string, detail = ""): number {
  rec.outcome = "needs-help";
  rec.reason = reason;
  rec.finishedAt = new Date().toISOString();
  saveRecord(rec);
  gh.editLabels(rec.issue, [gh.LABELS.needsHelp], [gh.LABELS.working]);
  gh.comment(
    rec.issue,
    [`**The factory stopped and needs a person.** ${reason}`, detail, `Run: ${rec.runUrl}`].filter(Boolean).join("\n\n"),
  );
  log("stopped:", reason);
  return 2;
}

// ---------------------------------------------------------------- structured outputs

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    fits: { type: "boolean" },
    reuse: { type: "array", items: { type: "string" } },
    affected: { type: "array", items: { type: "string" } },
    criteriaIssues: { type: "array", items: { type: "string" } },
    plan: { type: "array", items: { type: "string" } },
    unknowns: { type: "array", items: { type: "string" } },
  },
  required: ["fits", "plan", "affected", "criteriaIssues", "unknowns"],
};

const IMPL_SCHEMA = {
  type: "object",
  properties: {
    criteria: {
      type: "array",
      items: {
        type: "object",
        properties: { criterion: { type: "string" }, evidence: { type: "string" }, met: { type: "boolean" } },
        required: ["criterion", "evidence", "met"],
      },
    },
    summary: { type: "string" },
  },
  required: ["criteria", "summary"],
};

const FIX_SCHEMA = {
  type: "object",
  properties: {
    triage: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          verdict: { enum: ["valid", "invalid", "needs-human"] },
          evidence: { type: "string" },
        },
        required: ["id", "verdict", "evidence"],
      },
    },
    changes: { type: "string" },
  },
  required: ["triage", "changes"],
};

type Plan = { fits: boolean; reuse?: string[]; affected: string[]; criteriaIssues: string[]; plan: string[]; unknowns: string[] };
type Impl = { criteria: RunRecord["criteria"]; summary: string };
type Fix = { triage: Triage[]; changes: string };

const bullets = (xs: string[] = []) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "- none");

// ---------------------------------------------------------------- the run

/**
 * The token for a fetch or push. It rides along for that one git command only (the checkout
 * keeps no credentials on disk for the agent to read); see pushCommit and fetchBranch.
 */
const pushToken = () => process.env.GH_TOKEN || process.env.GITHUB_TOKEN;

/** Where the runner fetches and pushes: named here, never read from a remote the agent could rewrite. */
const remoteUrl = (repoSlug: string) => `https://github.com/${repoSlug}.git`;

/** For anything that can run code the agent wrote: npm scripts and tests. None of it gets a GitHub token. */
const npmEnv = () => withoutGitHubTokens(process.env);

type Workspace = {
  cwd: string;
  /** The object store, resolved before the agent runs (pushCommit borrows it). */
  objects: string;
  /** What the remote branch held before the run (null: it did not exist); the push may only replace that. */
  lease: string | null;
};

function prepareWorkspace(branch: string, inPlace: boolean, n: number, repoSlug: string): Workspace {
  fetchBranch(ROOT, remoteUrl(repoSlug), "main", pushToken());
  const lease = trackedCommit(ROOT, branch);
  let cwd = ROOT;
  if (inPlace) {
    localGit(ROOT, ["checkout", "-B", branch, "origin/main"]);
  } else {
    cwd = join(ROOT, ".factory", "work", String(n));
    tryLocalGit(ROOT, ["worktree", "remove", "--force", cwd]);
    releaseBranch(ROOT, branch);
    localGit(ROOT, ["worktree", "add", "-B", branch, cwd, "origin/main"]);
    must("npm", ["ci", "--no-audit", "--no-fund"], { cwd, env: npmEnv() });
  }
  return { cwd, objects: objectStore(cwd), lease };
}

function runChecks(cwd: string): { ok: boolean; tail: string } {
  const r = run("npm", ["run", "check"], { cwd, env: npmEnv(), timeout: 15 * 60_000 });
  return { ok: r.code === 0, tail: (r.stdout + r.stderr).split("\n").slice(-60).join("\n") };
}

async function runTicket(issueNo: number | undefined, inPlace: boolean): Promise<number> {
  // Before anything else: --in-place must never commit or discard a person's own changes.
  if (inPlace) assertClean(ROOT);
  const policy = loadPolicy();
  const repoSlug = gh.repo();
  const issue = issueNo ? gh.getIssue(issueNo) : pick();
  if (!issue) {
    log("no ticket is ready for the factory");
    return 0;
  }
  const n = issue.number;
  if (!issue.labels.some((l) => l.name === gh.LABELS.ready)) {
    // The label came off before this run started (or never was on): nothing was asked of the factory.
    log(`ticket #${n} does not carry \`${gh.LABELS.ready}\`; nothing to do`);
    return 0;
  }
  const branch = `agent/${n}-${slugify(issue.title)}`;
  const rec: RunRecord = {
    issue: n,
    branch,
    startedAt: new Date().toISOString(),
    standards: [],
    criteria: [],
    rounds: [],
    costUsd: 0,
    runUrl: runUrl(),
  };

  const gate = intake(issue);
  if (!gate.ok) {
    rec.outcome = "rejected-at-intake";
    rec.reason = gate.reason;
    saveRecord(rec);
    gh.editLabels(n, [gh.LABELS.needsHelp], [gh.LABELS.ready]);
    gh.comment(n, `**The factory did not start this ticket:** ${gate.reason}.`);
    log("intake rejected:", gate.reason);
    return 2;
  }

  log(`ticket #${n}: ${issue.title}`);
  gh.editLabels(n, [gh.LABELS.working], [gh.LABELS.ready]);
  try {
    return workTicket(issue, rec, policy, repoSlug, inPlace);
  } catch (e) {
    // A crash must never leave the ticket on agent-working, where nothing picks it up again.
    const message = e instanceof Error ? e.message : String(e);
    log("run crashed:", message);
    return stopForHelp(rec, "the run crashed", "```\n" + message.slice(0, 1500) + "\n```");
  }
}

/** Everything after the ticket is labeled agent-working. Any throw lands in runTicket's catch. */
function workTicket(issue: gh.Issue, rec: RunRecord, policy: GatePolicy, repoSlug: string, inPlace: boolean): number {
  const n = issue.number;
  const branch = rec.branch;
  gh.comment(n, `Picked up by the factory (${rec.runUrl}). Branch \`${branch}\`.`);
  const workspace = prepareWorkspace(branch, inPlace, n, repoSlug);
  const { cwd } = workspace;

  // 0. Give the agent Qodo's Agentic Toolbox (Codebase Wisdom, Reviewer, Review Resolver, Get Rules).
  const skillFailures = installQodoSkills(cwd);
  rec.qodoSkillsMissing = skillFailures.map((f) => f.name);
  if (skillFailures.length) rec.qodoSkillsErrors = skillFailures.map((f) => `${f.name}: ${f.reason}`);
  log(skillFailures.length ? `qodo skills MISSING: ${skillFailures.map((f) => `${f.name} (${f.reason})`).join("; ")}` : "qodo skills: installed");

  // 1. Standards Qodo says apply to this ticket. A failed lookup is recorded and shown on the
  //    issue and in the PR, so it is never mistaken for "no standards apply".
  const std = standardsFor(cwd, repoSlug, issue.title, issue.body);
  rec.standards = std.ok ? normalizeStandards(std.raw) : [];
  if (!std.ok) rec.standardsError = (std.stderr.trim() || "no output").slice(0, 500);
  const standards = rec.standardsError
    ? "(the Qodo standards lookup FAILED, so none are listed; follow AGENTS.md)"
    : rec.standards.length
      ? bullets(rec.standards)
      : "(none returned)";
  log(rec.standardsError ? `standards lookup FAILED: ${rec.standardsError}` : `standards: ${rec.standards.length}`);

  // 2. Investigate before building (Codebase Wisdom).
  const inv = runAgent<Plan>(prompt("investigate", { ...ticketValues(issue), standards }), {
    cwd,
    allowedTools: READ_ONLY_TOOLS,
    jsonSchema: PLAN_SCHEMA,
    timeoutMs: 15 * 60_000,
  });
  rec.costUsd += inv.costUsd;
  if (!inv.ok || !inv.structured) return stopForHelp(rec, "the investigation step failed", inv.error ?? "");
  const plan = inv.structured;
  rec.plan = bullets(plan.plan);
  gh.comment(
    n,
    [
      "### Factory investigation",
      rec.standardsError ? `> **Warning:** the Qodo standards lookup failed, so this run has no project standards: \`${oneLine(rec.standardsError)}\`` : "",
      `**Fits the project:** ${plan.fits ? "yes" : "no"}`,
      "**Reuse**",
      bullets(plan.reuse),
      "**Affected**",
      bullets(plan.affected),
      "**Acceptance criteria questions**",
      bullets(plan.criteriaIssues),
      "**Plan**",
      bullets(plan.plan),
      "**Unknowns**",
      bullets(plan.unknowns),
    ]
      .filter(Boolean)
      .join("\n"),
  );
  if (!plan.fits) return stopForHelp(rec, "the investigation says the ticket does not fit the project as written", bullets(plan.criteriaIssues));

  // 3. Implement.
  const impl = runAgent<Impl>(prompt("implement", { ...ticketValues(issue), plan: rec.plan, standards }), {
    cwd,
    allowedTools: CODING_TOOLS,
    jsonSchema: IMPL_SCHEMA,
    env: qodoEnv(),
  });
  rec.costUsd += impl.costUsd;
  if (!impl.ok || !impl.structured) return stopForHelp(rec, "the implementation step failed", impl.error ?? "");
  rec.criteria = impl.structured.criteria;
  const unmet = criteriaProblems(acceptanceCriteria(issue.body), rec.criteria);
  if (unmet.length) return stopForHelp(rec, "the agent does not show every acceptance criterion met", bullets(unmet));
  if (dirtyPaths(cwd).length === 0) return stopForHelp(rec, "the agent finished without changing any file");

  // 4. Local quality gate: checks + Qodo review of uncommitted changes, fix, repeat.
  const history: string[][] = [];
  const memory = new Map<string, Triage>();
  const max = policy.local_review.max_rounds;
  let result: LocalGateResult | null = null;

  for (let round = 1; round <= max; round++) {
    const checks = runChecks(cwd);
    const review = localReview(cwd, {
      ticketUrl: issue.url,
      context: { decisions: plan.plan, notes: `Factory run for ticket #${n}`, recent_work: [] },
    });
    if (!review.ok) {
      // Fail closed: no review means no PR.
      return stopForHelp(rec, "Qodo local review did not complete, so the gate cannot be evaluated", "```\n" + review.stderr.slice(0, 1500) + "\n```");
    }
    const findings = normalizeFindings(review.raw, policy.local_review.unknown_severity_as);
    // Earlier rounds' verdicts carry over to the same finding when Qodo re-raises it.
    const triage = remapTriage(findings, memory);
    result = evaluateLocalGate(findings, triage, round, history, policy);
    if (!checks.ok && result.status === "pass") result = { ...result, status: round >= max ? "exhausted" : "fix" };
    rec.rounds.push({ round, checks: checks.ok ? "pass" : "fail", findings, gate: result.status, triage, agentCostUsd: 0 });
    log(`round ${round}: checks ${checks.ok ? "pass" : "FAIL"}, ${findings.length} finding(s), gate ${result.status}`);

    if (result.status === "pass") break;
    if (result.status !== "fix") {
      return stopForHelp(rec, gateReason(result), findingsTable(result.mustFix.concat(result.forHuman)));
    }

    history.push(result.mustFix.map(findingKey));
    const fix = runAgent<Fix>(
      prompt("fix", {
        number: n,
        title: issue.title,
        round,
        maxRounds: max,
        findings: JSON.stringify({ findings, failingChecks: checks.ok ? null : checks.tail }, null, 2),
        ticket: ticketText(issue),
        decisions: "none yet",
      }),
      { cwd, allowedTools: CODING_TOOLS, jsonSchema: FIX_SCHEMA, env: qodoEnv() },
    );
    rec.costUsd += fix.costUsd;
    rec.rounds.at(-1)!.agentCostUsd = fix.costUsd;
    if (!fix.ok || !fix.structured) return stopForHelp(rec, "the fix step failed", fix.error ?? "");
    for (const t of fix.structured.triage) {
      const f = findings.find((x) => x.id === t.id);
      if (f) memory.set(findingKey(f), t);
    }
    rec.rounds.at(-1)!.triage = fix.structured.triage;
  }
  if (!result || result.status !== "pass") return stopForHelp(rec, "the quality gate was not met");

  // 5. Commit, push, open the PR. Only the runner can do this.
  const sha = commitAll(cwd, [`${commitType(issue)}: ${issue.title} (#${n})`, `Factory run: ${rec.runUrl}`]);
  pushCommit({ objects: workspace.objects, sha, url: remoteUrl(repoSlug), branch, token: pushToken(), lease: workspace.lease });
  rec.outcome = "pr-opened";
  rec.finishedAt = new Date().toISOString();
  rec.pr = gh.createPull({ branch, title: issue.title, body: prBody(issue, rec, result, impl.structured.summary), labels: ["agent-pr"] });
  saveRecord(rec);
  gh.editLabels(n, [gh.LABELS.prOpen], [gh.LABELS.working]);
  log("opened", rec.pr);
  return 0;
}

function remapTriage(findings: Finding[], memory: Map<string, Triage>): Triage[] {
  return findings.flatMap((f) => {
    const t = memory.get(findingKey(f));
    return t ? [{ ...t, id: f.id }] : [];
  });
}

function gateReason(r: LocalGateResult): string {
  switch (r.status) {
    case "needs-human":
      return "a review finding needs a product decision the ticket does not settle";
    case "stalled":
      return "the same blocking findings survived two fix rounds in a row";
    case "exhausted":
      return "blocking findings were still open after the last allowed round";
    default:
      return `gate status ${r.status}`;
  }
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** Text made safe for one markdown table cell. */
const cell = (s: string, max = 240) => oneLine(s).replace(/\|/g, "\\|").slice(0, max);

function findingsTable(fs: Finding[]): string {
  if (!fs.length) return "";
  return ["| Severity | Type | Finding | Where |", "|---|---|---|---|", ...fs.map((f) => `| ${f.severity} | ${f.kind} | ${cell(f.title, 300)} | ${f.file ? `\`${f.file}${f.line ? `:${f.line}` : ""}\`` : ""} |`)].join("\n");
}

function prBody(issue: gh.Issue, rec: RunRecord, gate: LocalGateResult, summary: string): string {
  const rounds = rec.rounds
    .map((r) => {
      const by = (s: string) => r.findings.filter((f) => f.severity === s && f.status === "open").length;
      return `| ${r.round} | ${r.checks} | ${by("high")} / ${by("medium")} / ${by("low")} | ${r.gate} |`;
    })
    .join("\n");
  return [
    `Closes #${issue.number}`,
    "",
    `**Ticket:** ${issue.url}`,
    "",
    rec.standardsError
      ? `> **Warning:** the Qodo standards lookup failed, so this work was done without the project's review standards. Check it against them by hand.\n> \`${oneLine(rec.standardsError)}\`\n`
      : "",
    summary,
    "",
    "### Acceptance criteria",
    ...rec.criteria.map((c) => `- [${c.met ? "x" : " "}] ${c.criterion} — ${c.evidence}`),
    "",
    "### Plan",
    rec.plan ?? "",
    "",
    "### Local quality gate (Qodo review of uncommitted changes)",
    "| Round | Checks | Open findings H / M / L | Gate |",
    "|---|---|---|---|",
    rounds,
    "",
    gate.disputed.length ? `**Disputed with evidence:**\n${findingsTable(gate.disputed)}` : "",
    gate.flagged.length ? `**Low findings for the maintainer:**\n${findingsTable(gate.flagged)}` : "",
    "",
    `Standards applied: ${rec.standardsError ? "none, the lookup FAILED" : rec.standards.length || "none returned"}. Factory run: ${rec.runUrl}`,
    "",
    "<details><summary>Run record</summary>",
    "",
    "```json",
    JSON.stringify({ ...rec, rounds: rec.rounds.map((r) => ({ ...r, findings: r.findings.length })) }, null, 2),
    "```",
    "</details>",
  ].join("\n");
}

function commitType(issue: gh.Issue): string {
  const labels = issue.labels.map((l) => l.name);
  if (labels.includes("bug")) return "fix";
  if (labels.includes("puzzle")) return "puzzle";
  if (labels.includes("docs")) return "docs";
  return "feat";
}

function ticketValues(issue: gh.Issue) {
  return { number: issue.number, title: issue.title, url: issue.url, body: issue.body };
}

function qodoEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of ["QODO_API_KEY", "QODO_BASE_URL"]) if (process.env[k]) env[k] = process.env[k]!;
  return env;
}

function normalizeStandards(raw: unknown): string[] {
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      const name = o.name ?? o.title;
      if (typeof name === "string") out.push(typeof o.description === "string" ? `${name}: ${o.description}` : name);
      else Object.values(o).forEach(walk);
    }
  };
  walk(raw);
  return [...new Set(out)].slice(0, 20);
}

// ---------------------------------------------------------------- readiness

/** Qodo posts a "review in progress" comment while it works; the stored session says what it last finished. */
function reviewInProgress(n: number): boolean {
  const qodo = gh.issueComments(n).filter((c) => /qodo/i.test(c.user.login));
  return qodo.some((c) => /review (is )?in progress|reviewing this (pr|pull request)/i.test(c.body));
}

function assessPull(pr: gh.PullRequest, policy: GatePolicy): Readiness {
  if (pr.isCrossRepository) {
    // Out of the factory's scope: a person reviews it. No Qodo call, no evidence gathering.
    const review = { reviewedSha: null, skipped: false, failed: false, inProgress: false };
    return assessReadiness(
      { headSha: pr.headRefOid, fork: true, checks: [], review, findings: [], changedFiles: [], changedFileCount: 0 },
      policy,
    );
  }
  const found = prFindings(ROOT, pr.url);
  const session = found.ok ? reviewSessionOf(found.raw) : { reviewedSha: null, complete: false, status: null };
  const review = reviewStateOf(session, pr.headRefOid, reviewInProgress(pr.number));
  const findings = found.ok ? normalizeFindings(found.raw, policy.local_review.unknown_severity_as) : [];
  const assessed = assessReadiness(
    {
      headSha: pr.headRefOid,
      fork: false,
      checks: gh.checkRuns(pr.headRefOid),
      review,
      findings,
      changedFiles: gh.pullFiles(pr.number),
      changedFileCount: pr.changedFiles,
    },
    policy,
  );
  // Fail closed: without Qodo's data the PR cannot be called ready.
  return found.ok
    ? assessed
    : { route: "wait", reasons: ["Qodo review data could not be read", ...assessed.reasons], flagged: assessed.flagged };
}

function readiness(n: number, post: boolean): Readiness {
  const policy = loadPolicy();
  const pr = gh.getPull(n);
  const r = assessPull(pr, policy);
  if (post) {
    const icon = { wait: "⏳", fix: "🔧", human: "🙋", eligible: "✅" }[r.route];
    gh.upsertComment(
      n,
      "factory-readiness",
      [
        `### ${icon} Factory readiness: **${r.route}** for \`${pr.headRefOid.slice(0, 7)}\``,
        bullets(r.reasons),
        r.flagged.length ? `\n**Low findings for the maintainer**\n${findingsTable(r.flagged)}` : "",
        "\n_A person always merges. `eligible` means every gate in factory/gate.yml passed for this exact commit._",
      ].join("\n"),
    );
    const state = r.route === "eligible" ? "success" : r.route === "wait" ? "pending" : "failure";
    gh.setStatus(pr.headRefOid, state, "factory/readiness", `${r.route}: ${r.reasons[0] ?? ""}`);
  }
  return r;
}


// ---------------------------------------------------------------- PR checkouts

/**
 * The tickets a PR closes (as GitHub reads them), as the agent reads them, or the PR's own
 * description when it closes none. The agent has no GitHub access, so this is all it knows
 * about what was asked. Throws when a ticket cannot be read: the caller stops for a person
 * rather than let the agent fix the PR blind to the ticket's acceptance criteria and limits.
 */
function linkedTicket(pr: gh.PullRequest): string {
  return pullContext(pr, gh.closingIssues(pr.number).map((k) => gh.getIssue(k)));
}

/** Stops work on a PR for a person: a comment with the reason, and the needs-help label. */
function stopPull(n: number, who: string, reason: string): number {
  gh.comment(n, `**${who} stopped:** ${reason}`);
  gh.editLabels(n, [gh.LABELS.needsHelp]);
  log(`${who} stopped:`, oneLine(reason).slice(0, 300));
  return 2;
}

const errorText = (e: unknown) => oneLine(e instanceof Error ? e.message : String(e)).slice(0, 500);

/**
 * A checkout of the PR's branch for the agent: a fresh worktree (or the root with --in-place),
 * plus where to push, the object store and the head commit the checkout starts from, all
 * resolved before the agent can touch the checkout. Pushes go on top of exactly that head.
 */
function checkoutPull(pr: gh.PullRequest, inPlace: boolean): { url: string; cwd: string; objects: string; head: string } {
  const url = remoteUrl(gh.repo());
  fetchBranch(ROOT, url, pr.headRefName, pushToken());
  const head = trackedCommit(ROOT, pr.headRefName);
  if (!head) throw new Error(`fetched ${pr.headRefName}, but origin/${pr.headRefName} names no commit`);
  let cwd = ROOT;
  if (inPlace) {
    localGit(ROOT, ["checkout", "-B", pr.headRefName, head]);
  } else {
    cwd = join(ROOT, ".factory", "work", `pr-${pr.number}`);
    tryLocalGit(ROOT, ["worktree", "remove", "--force", cwd]);
    const released = releaseBranch(ROOT, pr.headRefName);
    if (released.length) log(`released ${pr.headRefName} from ${released.join(", ")}`);
    localGit(ROOT, ["worktree", "add", "-B", pr.headRefName, cwd, head]);
    must("npm", ["ci", "--no-audit", "--no-fund"], { cwd, env: npmEnv() });
  }
  return { url, cwd, objects: objectStore(cwd), head };
}

// ---------------------------------------------------------------- ci (failed required checks)

const CI_SCHEMA = {
  type: "object",
  properties: {
    failed: { type: "string", description: "What failed, quoted from the log: job, step, test, assertion and actual value." },
    cause: { enum: ["code", "test", "environment", "needs-human"] },
    evidence: { type: "string", description: "Why this cause: file:line, ticket text, docs, commands run and their output." },
    changes: { type: "string", description: "What you changed, or \"nothing\"." },
  },
  required: ["failed", "cause", "evidence", "changes"],
  additionalProperties: false,
} as const;
type CiTriage = { failed: string; cause: "code" | "test" | "environment" | "needs-human"; evidence: string; changes: string };

/**
 * Turns a red required check into evidence the agent can act on. The runner fetches the
 * failed job's log (the agent has no GitHub access), keeps the lines around the failure,
 * and asks the agent to investigate one cause. A code or test fix is committed only after
 * `npm run check` passes; an environment cause gets a rerun of the failed jobs instead of a
 * change; anything else goes to a person. Qodo's old `/checks` CI feedback was retired on
 * 1 Oct 2026, so the log excerpt is the runner's own.
 */
async function ciFix(n: number, inPlace: boolean, decisionsFile?: string): Promise<number> {
  const policy = loadPolicy();
  if (decisionsFile && !existsSync(decisionsFile)) throw new Error(`decisions file not found: ${decisionsFile}`);
  const decisions = decisionsFile ? readFileSync(decisionsFile, "utf8").trim() : "none yet";
  const pr = gh.getPull(n);
  if (pr.isCrossRepository) {
    log(`PR #${n} comes from a fork: ${FORK_REASON}.`);
    return 2;
  }
  if (inPlace) assertClean(ROOT);
  const repoSlug = gh.repo();
  const failed = failedRequiredJobs(gh.checkRuns(pr.headRefOid), policy.pull_request.required_checks, pr.headRefOid);
  if (!failed.length) {
    log(`PR #${n}: no failed required check on ${pr.headRefOid.slice(0, 7)}`);
    return 0;
  }
  const jobs = failed.map((j) => {
    const text = jobLog(repoSlug, j.jobId);
    return { ...j, excerpt: text === null ? "(the job log could not be fetched)" : logExcerpt(text) };
  });
  log(`PR #${n}: ${jobs.length} failed required check(s): ${jobs.map((j) => j.name).join(", ")}`);

  let ticket: string;
  try {
    ticket = linkedTicket(pr);
  } catch (e) {
    return stopPull(n, "CI triage", `the ticket this PR closes could not be read (${errorText(e)}), and the agent does not fix a PR without it. A person needs to look at the failed job.`);
  }

  const { url, cwd, objects, head } = checkoutPull(pr, inPlace);
  const agent = runAgent<CiTriage>(
    prompt("ci", {
      number: n,
      title: pr.title,
      sha: pr.headRefOid,
      ticket,
      jobs: jobs.map((j) => `### ${j.name} (${j.conclusion})\n${j.url ?? "(no link)"}\n\`\`\`\n${j.excerpt}\n\`\`\``).join("\n\n"),
      decisions,
    }),
    { cwd, allowedTools: CODING_TOOLS, jsonSchema: CI_SCHEMA, env: qodoEnv() },
  );
  if (!agent.ok || !agent.structured) {
    // Nothing is pushed, so nothing the agent half-did stays in the checkout either.
    discardChanges(cwd);
    return stopPull(n, "CI triage", `the agent could not finish (${agent.error ?? "no result"}). A person needs to look at the failed job.`);
  }
  const t = agent.structured;
  let outcome: string;
  let needsPerson = false;
  if ((t.cause === "code" || t.cause === "test") && dirtyPaths(cwd).length) {
    const checks = runChecks(cwd);
    if (!checks.ok) {
      discardChanges(cwd);
      outcome = "`npm run check` failed after the change, so nothing was pushed.\n```\n" + checks.tail.slice(-1200) + "\n```";
      needsPerson = true;
    } else {
      const sha = commitAll(cwd, [`fix: failed CI check on #${n}`, t.changes]);
      try {
        // On top of the head the agent worked on, and only while the branch still holds it.
        pushCommit({ objects, sha, url, branch: pr.headRefName, token: pushToken(), parent: head });
        outcome = `pushed \`${sha.slice(0, 7)}\` after \`npm run check\` passed. CI and Qodo review run on the new head; readiness updates when they land.`;
      } catch (e) {
        outcome = `nothing was pushed: the branch is no longer at \`${head.slice(0, 7)}\`, where the agent worked (a new push or a force-push), or the push failed (${errorText(e)}).`;
        needsPerson = true;
      }
    }
  } else if (t.cause === "environment") {
    discardChanges(cwd);
    const rerun = [...new Set(jobs.map((j) => j.runId))].map((id) =>
      id === null ? "a check that names no workflow run: rerun FAILED to start" : `${id}: ${rerunFailed(repoSlug, id) ? "rerun started" : "rerun FAILED to start"}`,
    );
    outcome = `no code change; failed jobs rerun (${rerun.join(", ")}).`;
    needsPerson = rerun.some((r) => r.includes("FAILED"));
  } else {
    discardChanges(cwd);
    outcome = t.cause === "needs-human" ? "nothing changed: a person has to decide (see evidence)." : "the agent called it a code or test problem but changed nothing.";
    needsPerson = true;
  }
  gh.comment(
    n,
    [
      `### CI triage for \`${pr.headRefOid.slice(0, 7)}\``,
      ...jobs.map((j) => `- **${j.name}** ${j.conclusion}: ${j.url ?? "(no link)"}`),
      `\n**What failed (from the log):** ${t.failed}`,
      `\n**Cause:** \`${t.cause}\``,
      `\n**Evidence:** ${t.evidence}`,
      `\n**Changed:** ${t.changes}`,
      `\n**Outcome:** ${outcome}`,
      ...jobs.map((j) => `\n<details><summary>Log excerpt: ${j.name}</summary>\n\n\`\`\`\n${j.excerpt.slice(0, 6000)}\n\`\`\`\n</details>`),
    ].join("\n"),
  );
  if (needsPerson) gh.editLabels(n, [gh.LABELS.needsHelp]);
  return needsPerson ? 2 : 0;
}

// ---------------------------------------------------------------- resolve (Review Resolver loop)

/**
 * Works through Qodo's open findings on a PR: the agent checks each one against the
 * code and the ticket, fixes the valid ones, and the runner records the outcome in Qodo
 * (mark-implemented with what changed, or dismiss with the evidence) and pushes.
 * Qodo re-reviews the new head; readiness decides what happens next.
 */
async function resolvePull(n: number, inPlace: boolean, decisionsFile?: string): Promise<number> {
  const policy = loadPolicy();
  if (decisionsFile && !existsSync(decisionsFile)) throw new Error(`decisions file not found: ${decisionsFile}`);
  const decisions = decisionsFile ? readFileSync(decisionsFile, "utf8").trim() : "none yet";
  const pr = gh.getPull(n);
  if (pr.isCrossRepository) {
    // A fork's branch name can match a branch here (even main); never fetch or push it.
    log(`PR #${n} comes from a fork. The Review Resolver only works on branches in this repository: ${FORK_REASON}.`);
    return 2;
  }
  // --in-place must never commit or discard a person's own changes.
  if (inPlace) assertClean(ROOT);
  const found = prFindings(ROOT, pr.url);
  if (!found.ok) {
    log("could not read Qodo findings:", found.stderr.slice(0, 300));
    return 2;
  }
  const open = normalizeFindings(found.raw, policy.local_review.unknown_severity_as).filter((f) => f.status === "open");
  if (!open.length) {
    log(`PR #${n}: no open Qodo findings`);
    return 0;
  }
  log(`PR #${n}: ${open.length} open finding(s)`);

  let ticket: string;
  try {
    ticket = linkedTicket(pr);
  } catch (e) {
    return stopPull(n, "Review Resolver", `the ticket this PR closes could not be read (${errorText(e)}), and the agent does not fix findings without it. A person needs to look at the findings.`);
  }

  const { url, cwd, objects, head } = checkoutPull(pr, inPlace);

  const fix = runAgent<Fix>(
    prompt("fix", {
      number: n,
      title: pr.title,
      round: 1,
      maxRounds: 1,
      findings: JSON.stringify({ source: "Qodo PR review", pr: pr.url, findings: open }, null, 2),
      ticket,
      decisions,
    }),
    { cwd, allowedTools: CODING_TOOLS, jsonSchema: FIX_SCHEMA, env: qodoEnv() },
  );
  if (!fix.ok || !fix.structured) {
    // Nothing is pushed, so nothing the agent half-did stays in the checkout either.
    discardChanges(cwd);
    return stopPull(n, "Review Resolver", `the agent could not finish (${fix.error ?? "no result"}). A person needs to look at the findings.`);
  }
  const checks = runChecks(cwd);
  if (!checks.ok) {
    discardChanges(cwd);
    return stopPull(n, "Review Resolver", "`npm run check` fails after the fixes, so nothing was pushed.\n\n```\n" + checks.tail.slice(-1500) + "\n```");
  }

  const { triage, changes } = fix.structured;
  const plan = planResolution(open, triage, policy);
  // A finding only counts as fixed when the agent actually changed something.
  const changed = plan.fixed.length > 0 && dirtyPaths(cwd).length > 0;
  const unfixed = changed ? [] : plan.fixed;

  if (!changed) {
    // Nothing was fixed, so nothing is pushed: drop everything the agent left behind,
    // staged deletions included.
    discardChanges(cwd);
  } else {
    const sha = commitAll(cwd, [`fix: address Qodo review findings on #${n}`, changes]);
    // On top of the head the agent worked on, and only while the branch still holds it: never
    // replaces commits pushed meanwhile, never brings back commits a force-push dropped.
    try {
      pushCommit({ objects, sha, url, branch: pr.headRefName, token: pushToken(), parent: head });
    } catch (e) {
      // Nothing reached the PR, so nothing is recorded in Qodo either.
      return stopPull(
        n,
        "Review Resolver",
        `nothing was pushed: the branch is no longer at \`${head.slice(0, 7)}\`, where the agent worked (a new push or a force-push), or the push failed (${errorText(e)}). Run the resolver again on the new head.`,
      );
    }
  }

  // Record each outcome in Qodo, and keep what Qodo refused: a failed update must not read as done.
  const notRecorded = new Map<string, string>();
  const record = (ids: string[], call: () => { ok: boolean; stderr: string }) => {
    const r = call();
    if (!r.ok) for (const id of ids) notRecorded.set(id, oneLine(r.stderr) || "the Qodo CLI failed");
  };
  if (changed) {
    const ids = plan.fixed.map((f) => f.id);
    record(ids, () => markImplemented(cwd, ids, changes.slice(0, 900)));
  }
  for (const { finding, triage: t } of plan.dismissed) {
    record([finding.id], () => dismiss(cwd, [finding.id], t.evidence.slice(0, 900)));
  }

  const evidenceOf = (f: Finding) => triage.find((t) => t.id === f.id)?.evidence ?? "";
  const rows: [Finding, string][] = [
    ...plan.fixed.map((f): [Finding, string] => [f, changed ? "fixed" : "called valid, but nothing changed"]),
    ...plan.dismissed.map(({ finding }): [Finding, string] => [finding, "invalid, dismissed"]),
    ...plan.forHuman.map((f): [Finding, string] => [f, "needs a person"]),
    ...plan.untriaged.map((f): [Finding, string] => [f, "no verdict from the agent"]),
    ...plan.flagged.map((f): [Finding, string] => [f, "low: left open for the maintainer"]),
  ];
  const row = ([f, decision]: [Finding, string]) => {
    const failed = notRecorded.get(f.id);
    const shown = failed ? `${decision}, NOT recorded in Qodo (${failed})` : decision;
    return `| ${f.severity} | ${cell(f.title, 300)} | ${cell(shown)} | ${cell(evidenceOf(f))} |`;
  };
  const needsPerson = plan.forHuman.length + plan.untriaged.length + unfixed.length + notRecorded.size;
  gh.comment(
    n,
    [
      "### Review Resolver",
      "| Severity | Finding | Decision | Evidence |",
      "|---|---|---|---|",
      ...rows.map(row),
      `\n**Changed:** ${changed ? changes : "nothing was pushed."}`,
      plan.forHuman.length ? `\n**Needs a person:** ${plan.forHuman.length} finding(s) above need a product decision.` : "",
      plan.untriaged.length ? `\n**Needs a person:** the agent returned no verdict for ${plan.untriaged.length} blocking finding(s) above.` : "",
      unfixed.length ? `\n**Needs a person:** ${unfixed.length} finding(s) were called valid but the agent changed nothing.` : "",
      notRecorded.size ? `\n**Needs a person:** Qodo did not record ${notRecorded.size} decision(s) above; they are still open there.` : "",
      changed ? "\n`npm run check` passed before the push. Qodo re-reviews the new head; readiness updates when it lands." : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  if (needsPerson) gh.editLabels(n, [gh.LABELS.needsHelp]);
  return needsPerson ? 2 : 0;
}

// ---------------------------------------------------------------- main

async function main(): Promise<number> {
  const cmd = process.argv[2];
  if (cmd === "pick") {
    const issue = pick();
    console.log(issue ? JSON.stringify({ number: issue.number, title: issue.title, intake: intake(issue) }, null, 2) : "nothing to do");
    return 0;
  }
  if (cmd === "run") {
    const n = arg("issue");
    return runTicket(n ? Number(n) : undefined, flag("in-place"));
  }
  if (cmd === "readiness") {
    const n = Number(arg("pr"));
    if (!n) throw new Error("--pr N is required");
    const r = readiness(n, flag("post"));
    console.log(JSON.stringify(r, null, 2));
    return 0;
  }
  if (cmd === "resolve") {
    const n = Number(arg("pr"));
    if (!n) throw new Error("--pr N is required");
    return resolvePull(n, flag("in-place"), arg("decisions"));
  }
  if (cmd === "ci") {
    const n = Number(arg("pr"));
    if (!n) throw new Error("--pr N is required");
    return ciFix(n, flag("in-place"), arg("decisions"));
  }
  console.error(
    "usage: tsx factory/cli.ts pick | run [--issue N] [--in-place] | readiness --pr N [--post] | resolve --pr N [--in-place] [--decisions file.md] | ci --pr N [--in-place] [--decisions file.md]",
  );
  return 64;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
