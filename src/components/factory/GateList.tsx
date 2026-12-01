import type { ReactNode } from "react";
import { classNames } from "../cx";
import s from "./factory.module.css";

const cx = classNames(s);

type Gate = {
  name: string;
  tone?: "qo" | "hm";
  planned?: boolean;
  passes: ReactNode[];
  evidence: ReactNode;
  fails: ReactNode;
};

/*
 * The factory's gates as the runner enforces them. The thresholds are factory/gate.yml on the
 * factory-runner branch (must_fix high+medium, flag low, unknown severity counts as high,
 * max_rounds 3, stall_rounds 2, the two required checks, review of the head, protected paths);
 * that file is not in this branch, so the list is written out here. "Sealed" is planned, and says so.
 */
const GATES: Gate[] = [
  {
    name: "Ticket",
    passes: [
      <>
        A maintainer adds the <code>ready-for-agent</code> label, or the 02:10 UTC cron finds a ticket that has it. The
        ticket carries acceptance criteria and the house rules.
      </>,
    ],
    evidence: "The GitHub issue, and who added the label.",
    fails: (
      <>
        Not started. The issue gets <code>agent-needs-help</code> and a comment that says why.
      </>
    ),
  },
  {
    name: "Coding agent",
    passes: [
      <>
        Qodo&apos;s Codebase Wisdom investigates the ticket first. Then the agent writes the change, the puzzle&apos;s{" "}
        <code>answer.json</code> and its <code>check.test.ts</code>, with exactly one planted problem.
      </>,
    ],
    evidence: "The run log and the commit on the agent's branch.",
    fails: (
      <>
        The run stops and asks a person: <code>agent-needs-help</code>.
      </>
    ),
  },
  {
    name: "Qodo local review",
    tone: "qo",
    passes: [
      "No valid High or Medium finding is left on the uncommitted change. Low is flagged for the maintainer and never blocks. A finding whose severity can't be read counts as High.",
      <>
        The planted problem is triaged against <code>answer.json</code> and kept.
      </>,
    ],
    evidence: (
      <>
        <code>qodo review</code> output for each round, plus the agent&apos;s triage of every finding: valid, invalid
        with evidence, or needs a person.
      </>
    ),
    fails:
      "Fix and review again, 3 rounds at most. If the same blocking findings survive 2 rounds in a row, the run stalls and goes to a person.",
  },
  {
    name: "CI",
    passes: [
      <>
        Both required checks succeed on the head commit: “typecheck, lint, unit, puzzles” and “build and e2e”. The
        puzzle&apos;s own check proves its problem: <code>defect reproduces on after/</code>,{" "}
        <code>fix resolves it on fixed/</code>.
      </>,
    ],
    evidence: "GitHub check runs for the head SHA.",
    fails: (
      <>
        Readiness routes the pull request to <b>fix</b>: back to the agent.
      </>
    ),
  },
  {
    name: "Qodo PR review",
    tone: "qo",
    passes: [
      "Qodo's latest completed review covers the head commit and leaves no open High or Medium finding. This is the call you're compared with after you play.",
    ],
    evidence: "Qodo's review on the pull request, at the head SHA.",
    fails: (
      <>
        Review missing, running or older than the head: <b>wait</b>. Blocking finding: <b>fix</b>. Review skipped:{" "}
        <b>human</b>.
      </>
    ),
  },
  {
    name: "A person merges",
    tone: "hm",
    passes: [
      <>
        A person approves and merges. Protected paths always end up here, however clean the review:{" "}
        <code>puzzles/*/answer.json</code>, <code>factory/**</code>, <code>.github/workflows/**</code>,{" "}
        <code>.pr_agent.toml</code>, <code>REVIEW.md</code>, <code>AGENTS.md</code>.
      </>,
    ],
    evidence: "The readiness comment on the pull request, with its route and reasons.",
    fails: "Nothing merges. The agent never merges its own pull request.",
  },
  {
    name: "Sealed",
    planned: true,
    passes: ["The answer key is hashed and committed before the puzzle goes live at 00:00 UTC."],
    evidence: (
      <>
        The sha256 of <code>answer.json</code>. Every guess is graded server-side against it.
      </>
    ),
    fails: "The puzzle doesn't publish. Tomorrow's stays sealed until it does.",
  },
];

const ROUTES = ["wait", "fix", "human", "eligible"] as const;

export function GateList() {
  return (
    <section className="s" id="gates" aria-labelledby="gates-h">
      <div className="wrap">
        <div className="sh">
          <h2 id="gates-h" className="h2 rv">
            The gates
          </h2>
          <p className="lede rv d1">
            Each gate reads one kind of evidence and has one answer when it fails. The thresholds are{" "}
            <code>factory/gate.yml</code>, and they&apos;re the same for every ticket.
          </p>
        </div>
        <div className={cx("gl", "rv")}>
          <div className={cx("gl-row", "gl-head")} aria-hidden="true">
            <span>Gate</span>
            <span>Passes when</span>
            <span>Evidence</span>
            <span>If it fails</span>
          </div>
          {GATES.map((g, i) => (
            <div key={g.name} className={cx("gl-row", g.tone)}>
              <div>
                <span className={cx("k")}>{i + 1}</span>
                <h3>{g.name}</h3>
                {g.planned && <span className={cx("tag")}>planned</span>}
              </div>
              <div>
                <span className={cx("gl-lbl")}>Passes when</span>
                {g.passes.map((p, j) => (
                  <p key={j}>{p}</p>
                ))}
              </div>
              <div>
                <span className={cx("gl-lbl")}>Evidence</span>
                <p>{g.evidence}</p>
              </div>
              <div>
                <span className={cx("gl-lbl")}>If it fails</span>
                <p>{g.fails}</p>
              </div>
            </div>
          ))}
        </div>
        <p className={cx("order", "rv")}>
          <b>Readiness decides in this order:</b>
          {ROUTES.map((r) => (
            <span key={r} className={cx("stp", r === "human" && "on")}>
              {r}
            </span>
          ))}
          <span>Every puzzle changes an answer key, so every puzzle stops at human.</span>
        </p>
      </div>
    </section>
  );
}
