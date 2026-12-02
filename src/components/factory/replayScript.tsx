/*
 * The factory hero replays the run behind practice puzzle 006 (PR #442, "Audit-log API token changes").
 *
 * REAL: the ticket, its criteria, house rules R1-R3, diff lines 10-18 and 21-31 of src/tokens/handlers.ts
 * with their hunk header, the planted line (L27, rule R1) and its fix; the gate behaviour (gate.yml
 * thresholds, readiness order, labels, the 02:10 UTC cron, the check names).
 *
 * ILLUSTRATIVE until the live ledger is wired: SHAs (9c41e2a, 4e1d0b7, 7f3c2a1), every duration and
 * wall-clock time except the 02:10 cron, the Codebase Wisdom notes, the wording of Qodo's comment, the
 * round-1 draft of L29 and its Medium finding, check durations and the sha256. The caption says so.
 */
import type { ReactNode } from "react";
import { classNames } from "../cx";
import s from "./factory.module.css";

const cx = classNames(s);

export type DiffRow = { k: "fold" | "ctx" | "add" | "hunk"; n?: number; t: string; draft?: string };

export const ROWS: DiffRow[] = [
  { k: "fold", t: "⋯  lines 1–9 folded" },
  { k: "ctx", n: 10, t: "  const token = deps.store.issue(userId);" },
  { k: "add", n: 11, t: "  deps.audit.record({" },
  { k: "add", n: 12, t: "    actor: userId," },
  { k: "add", n: 13, t: '    action: "token.created",' },
  { k: "add", n: 14, t: "    token: redact(token)," },
  { k: "add", n: 15, t: "    at: deps.clock.now()," },
  { k: "add", n: 16, t: "  });" },
  { k: "ctx", n: 17, t: "  return { status: 201, body: { token } };" },
  { k: "ctx", n: 18, t: "}" },
  { k: "hunk", t: "@@ -12,11 +21,24 @@" },
  { k: "ctx", n: 21, t: '  if (deps.store.ownerOf(oldToken) !== userId) return httpError(404, "token_not_found");' },
  { k: "ctx", n: 22, t: "  const token = deps.store.issue(userId);" },
  { k: "ctx", n: 23, t: "  deps.store.revoke(oldToken);" },
  { k: "add", n: 24, t: "  deps.audit.record({" },
  { k: "add", n: 25, t: "    actor: userId," },
  { k: "add", n: 26, t: '    action: "token.rotated",' },
  { k: "add", n: 27, t: "    token," },
  { k: "add", n: 28, t: "    replaces: redact(oldToken)," },
  { k: "add", n: 29, t: "    at: deps.clock.now(),", draft: "    at: Date.now()," },
  { k: "add", n: 30, t: "  });" },
  { k: "ctx", n: 31, t: "  return { status: 201, body: { token } };" },
];

export type StepId =
  | "idle"
  | "ticket"
  | "wisdom"
  | "implement"
  | "r1"
  | "fix"
  | "r2"
  | "ci"
  | "qodo"
  | "route"
  | "approve"
  | "seal";

type Step = { id: StepId; gate: number; dur: number; chip: string; tone: "" | "go" | "q" | "seal"; clock: string; status: ReactNode };

const Q = () => <span className={cx("q")}>Qodo</span>;

export const STEPS: Step[] = [
  {
    id: "idle",
    gate: -1,
    dur: 900,
    chip: "02:10 cron",
    tone: "",
    clock: "02:10:00",
    status: (
      <>
        Nightly cron at 02:10 UTC · next ticket labelled <b>ready-for-agent</b>
      </>
    ),
  },
  {
    id: "ticket",
    gate: 0,
    dur: 1700,
    chip: "ticket picked",
    tone: "go",
    clock: "02:10:04",
    status: (
      <>
        Picked <b>#442</b> · 3 acceptance criteria, 3 house rules
      </>
    ),
  },
  {
    id: "wisdom",
    gate: 1,
    dur: 2100,
    chip: "investigating",
    tone: "q",
    clock: "02:10:52",
    status: (
      <>
        <Q /> Codebase Wisdom maps the code the ticket touches
      </>
    ),
  },
  {
    id: "implement",
    gate: 1,
    dur: 1900,
    chip: "writing the change",
    tone: "go",
    clock: "02:16:51",
    status: <>The coding agent writes the change and plants one problem</>,
  },
  {
    id: "r1",
    gate: 2,
    dur: 2100,
    chip: "local review · round 1",
    tone: "q",
    clock: "02:18:12",
    status: (
      <>
        <Q /> local review: <b>High · R1</b> on L27, <b>Medium · R2</b> on L29
      </>
    ),
  },
  {
    id: "fix",
    gate: 2,
    dur: 2000,
    chip: "fixing 1 Medium",
    tone: "go",
    clock: "02:19:20",
    status: <>L29 is a valid Medium → fixed. L27 is the planted problem, triaged against answer.json → kept</>,
  },
  {
    id: "r2",
    gate: 2,
    dur: 1700,
    chip: "local review · round 2",
    tone: "q",
    clock: "02:20:03",
    status: <>Round 2: only the planted finding is left · clean in 2 of 3 rounds</>,
  },
  {
    id: "ci",
    gate: 3,
    dur: 2200,
    chip: "checks passed",
    tone: "go",
    clock: "02:22:40",
    status: (
      <>
        <span className={cx("ok")}>✓</span> typecheck, lint, unit, puzzles <span className={cx("ok")}>✓</span> build and
        e2e · defect reproduces on after/, fix resolves it on fixed/
      </>
    ),
  },
  {
    id: "qodo",
    gate: 4,
    dur: 2300,
    chip: "PR review @ 9c41e2a",
    tone: "q",
    clock: "02:26:45",
    status: (
      <>
        <Q /> on the pull request at 9c41e2a: 1 finding · rule violation · <b>L27</b>, the planted line
      </>
    ),
  },
  {
    id: "route",
    gate: 5,
    dur: 2100,
    chip: "routed → human",
    tone: "go",
    clock: "02:26:46",
    status: (
      <>
        Readiness{" "}
        <span className={cx("stops")}>
          <i>wait</i>
          <i>fix</i>
          <i className={cx("on")}>human</i>
          <i>eligible</i>
        </span>{" "}
        · protected path changed
      </>
    ),
  },
  {
    id: "approve",
    gate: 5,
    dur: 1500,
    chip: "approved · merged",
    tone: "go",
    clock: "09:14:09",
    status: <>Approved and merged by a maintainer</>,
  },
  {
    id: "seal",
    gate: 6,
    dur: 3800,
    chip: "sealed · 3f9a…c1",
    tone: "seal",
    clock: "09:14:40",
    status: (
      <>
        Answer key sealed · sha256 3f9a…c1 · published as practice PR <b>#442</b>
      </>
    ),
  },
];

export const stepIndex = (id: StepId) => STEPS.findIndex((st) => st.id === id);

type Gate = { name: string; short: string; dur: string; q?: boolean; sub: (step: number) => ReactNode };

/** The rail. `sub` changes as the replay moves through the gate. */
export const GATES: Gate[] = [
  { name: "Ticket", short: "Ticket", dur: "02:10", sub: () => "#442 · ready-for-agent" },
  {
    name: "Agent",
    short: "Agent",
    dur: "6m 47s",
    sub: () => (
      <>
        <span className={cx("qv")}>Wisdom</span> → coding agent
      </>
    ),
  },
  {
    name: "Local review",
    short: "Local",
    dur: "3m 12s",
    q: true,
    sub: (step) =>
      step >= stepIndex("r2") ? (
        <>
          <span className={cx("qv")}>Qodo</span> · 2 rounds · clean
        </>
      ) : step >= stepIndex("fix") ? (
        "fixing L29 · R2"
      ) : step >= stepIndex("r1") ? (
        <>
          <span className={cx("qv")}>Qodo</span> · round 1 · 1 Medium
        </>
      ) : (
        <>
          <span className={cx("qv")}>Qodo</span> · uncommitted change
        </>
      ),
  },
  { name: "Tests", short: "Tests", dur: "2m 37s", sub: () => "2 required checks" },
  {
    name: "Qodo PR review",
    short: "Qodo",
    dur: "4m 05s",
    q: true,
    sub: () => (
      <>
        <span className={cx("qv")}>Qodo</span> · head 9c41e2a
      </>
    ),
  },
  {
    name: "Human",
    short: "Human",
    dur: "6h 47m",
    sub: (step) =>
      step >= stepIndex("approve") ? "approved · merged" : step >= stepIndex("route") ? "routed: protected path" : "readiness router",
  },
  { name: "Sealed", short: "Sealed", dur: "09:14", sub: () => "answer key hashed" },
];

/**
 * How gate `k` reads on the rail at `step`: `past` once the run has moved beyond it, `active` (the
 * current step) while the replay is on it. Once sealed, the final gate is both: done, and still where
 * the replay is.
 */
export function gateCue(step: number, k: number): { past: boolean; active: boolean } {
  const st = STEPS[step]!;
  return { past: k < st.gate || (st.id === "seal" && k === GATES.length - 1), active: k === st.gate };
}

/** What clicking a gate opens: the artifact that gate produced. */
export const ARTIFACTS: { k: string; t: string; body: ReactNode }[] = [
  {
    k: "Gate 1 of 6 · Ticket",
    t: "Issue #442",
    body: (
      <>
        <p className={cx("meta")}>
          Labelled <code>ready-for-agent</code> by a maintainer · picked by the 02:10 UTC cron · becomes practice puzzle
          006
        </p>
        <p className={cx("ok")}>
          Security wants a trail of who created, rotated or revoked an API token, and when, so a leaked key can be
          traced.
        </p>
        <ol>
          <li>
            <span>AC 1</span>
            <span>
              Creating, rotating and revoking a token each write exactly one audit entry with who did it, what they did
              and when.
            </span>
          </li>
          <li>
            <span>AC 2</span>
            <span>A rotation entry says which token replaced which, so the chain can be followed.</span>
          </li>
          <li>
            <span>AC 3</span>
            <span>Attempts on someone else&apos;s token or an unknown token return 404 and write no entry.</span>
          </li>
        </ol>
        <ol>
          <li>
            <span>R1</span>
            <span>
              Never put a secret or token in a log line or audit entry. Identify a token with <code>redact(token)</code>.
            </span>
          </li>
          <li>
            <span>R2</span>
            <span>
              Audit timestamps come from the injected clock, never <code>Date.now()</code>.
            </span>
          </li>
          <li>
            <span>R3</span>
            <span>Audit actions are named &lt;resource&gt;.&lt;past-tense verb&gt;.</span>
          </li>
        </ol>
      </>
    ),
  },
  {
    k: "Gate 2 of 6 · Agent",
    t: "Run 7f3c2a1",
    body: (
      <>
        <p className={cx("meta")}>Qodo Codebase Wisdom 48s, then Claude Code 5m 59s</p>
        <dl className={cx("kv")}>
          <dt>Investigation</dt>
          <dd>
            <Q /> found <code>redact()</code> in <code>lib/redact.ts</code>, the <code>AuditLog.record</code> shape and
            the injected clock before any code was written.
          </dd>
          <dt>Changed</dt>
          <dd>
            <code>src/tokens/handlers.ts</code> +19 −1
            <br />
            <code>puzzles/006/answer.json</code> new
            <br />
            <code>puzzles/006/check.test.ts</code> new
          </dd>
          <dt>Commit</dt>
          <dd>
            <code>4e1d0b7</code> · labels <code>agent-working</code>
          </dd>
        </dl>
      </>
    ),
  },
  {
    k: "Gate 3 of 6 · Local review",
    t: "qodo review, 2 rounds",
    body: (
      <>
        <p className={cx("meta")}>
          Uncommitted change · fix valid High and Medium, flag Low, unreadable severity counts as High, 3 rounds at most,
          stop if the same blocking findings survive 2 rounds
        </p>
        <dl className={cx("kv")}>
          <dt>Round 1</dt>
          <dd>
            <span className={cx("q")}>High · R1</span> L27 writes the token in full → triage: planted, cites{" "}
            <code>answer.json</code>, kept
            <br />
            <span className={cx("q")}>Medium · R2</span> L29 timestamp from <code>Date.now()</code> → triage: valid, fixed
          </dd>
          <dt>Round 2</dt>
          <dd>
            <span className={cx("q")}>High · R1</span> L27 only → gate passes
          </dd>
        </dl>
        <div className={cx("snip")}>
          <div className={cx("sdel")}>
            <span className={cx("n")}>29</span>
            <span>−</span>
            <span>{"    at: Date.now(),"}</span>
          </div>
          <div className={cx("sadd")}>
            <span className={cx("n")}>29</span>
            <span>+</span>
            <span>{"    at: deps.clock.now(),"}</span>
          </div>
        </div>
      </>
    ),
  },
  {
    k: "Gate 4 of 6 · Tests",
    t: "Checks passed on 9c41e2a",
    body: (
      <dl className={cx("kv")}>
        <dt>Required</dt>
        <dd>
          <span className={cx("ok")}>✓</span> typecheck, lint, unit, puzzles · 1m 48s
          <br />
          <span className={cx("ok")}>✓</span> build and e2e · 2m 37s
        </dd>
        <dt>check.test.ts</dt>
        <dd>
          <span className={cx("ok")}>✓</span> defect reproduces on after/
          <br />
          <span className={cx("ok")}>✓</span> fix resolves it on fixed/
        </dd>
        <dt>The fix</dt>
        <dd>
          <code>token: redact(token),</code> on L27
        </dd>
      </dl>
    ),
  },
  {
    k: "Gate 5 of 6 · Qodo PR review",
    t: "Qodo review @ 9c41e2a",
    body: (
      <>
        <p className={cx("meta")}>The latest completed review covers the head commit, as gate.yml requires</p>
        <div className={cx("snip")}>
          <div className={cx("sadd")}>
            <span className={cx("n")}>26</span>
            <span>+</span>
            <span>{'    action: "token.rotated",'}</span>
          </div>
          <div className={cx("sadd", "qd")}>
            <span className={cx("n")}>27</span>
            <span>+</span>
            <span>{"    token,"}</span>
          </div>
          <div className={cx("sadd")}>
            <span className={cx("n")}>28</span>
            <span>+</span>
            <span>{"    replaces: redact(oldToken),"}</span>
          </div>
        </div>
        <div className={cx("quote")}>
          The rotation entry stores the new token in full. <code>token,</code> writes the live secret into the audit
          log, while R1 asks for <code>redact(token)</code> as <code>createToken</code> does.
          <small>Qodo · rule violation · src/tokens/handlers.ts L27</small>
        </div>
        <dl className={cx("kv")}>
          <dt>Found</dt>
          <dd>1 finding · rule violation · L27, the planted line</dd>
          <dt>Open</dt>
          <dd>0 other High or Medium · 0 Low flagged</dd>
        </dl>
      </>
    ),
  },
  {
    k: "Gate 6 of 6 · Human",
    t: "Readiness → human",
    body: (
      <>
        <div className={cx("route")}>
          <span>wait</span>
          <span>fix</span>
          <span className={cx("on")}>human</span>
          <span>eligible</span>
        </div>
        <dl className={cx("kv")}>
          <dt>Why</dt>
          <dd>
            Checks passed and Qodo reviewed the head with nothing blocking, but a protected path changed:{" "}
            <code>puzzles/006/answer.json</code>.
          </dd>
          <dt>Approved</dt>
          <dd>by a maintainer · 09:14 UTC · merged</dd>
        </dl>
        <p>The agent never merges its own pull request.</p>
      </>
    ),
  },
  {
    k: "After the gates",
    t: "Sealed and published",
    body: (
      <>
        <dl className={cx("kv")}>
          <dt>Answer key</dt>
          <dd>
            hashed before publish · sha256 <code>3f9a…c1</code>
          </dd>
          <dt>Published</dt>
          <dd>as practice PR #442</dd>
          <dt>Graded</dt>
          <dd>every guess is checked server-side against the sealed key</dd>
        </dl>
        <p>Daily puzzles go live at 00:00 UTC. Tomorrow&apos;s stays sealed until then.</p>
      </>
    ),
  },
];
