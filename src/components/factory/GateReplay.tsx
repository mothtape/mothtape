"use client";

import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "../useReducedMotion";
import { classNames } from "../cx";
import s from "./factory.module.css";
import { ARTIFACTS, GATES, ROWS, STEPS, stepIndex } from "./replayScript";

const cx = classNames(s);

const LAST = STEPS.length - 1;
const R1 = stepIndex("r1");
const CI = stepIndex("ci");
/** The planted line, and the round-1 draft line Qodo flags and the agent fixes. */
const PLANTED = 27;
const DRAFT = 29;
const SWEEP_MS = 1250;

type State = {
  step: number;
  /** The status line trails the step by a short fade. */
  statusStep: number;
  statusOut: boolean;
  /** Jumps (open a gate, pause, loop) skip transitions for a frame. */
  instant: boolean;
  fading: boolean;
  open: number;
  /** The last gate opened: its artifact stays in the sheet while the sheet slides away. */
  sheet: number;
  paused: boolean;
  /** Marks that wait for Qodo's sweep to reach their row. */
  pending: number[];
  /** The last step reached by an animated advance, and how many there were: only these run Qodo's sweep. */
  advancedTo: number;
  advances: number;
};

type Action =
  | { type: "advance" }
  | { type: "statusIn" }
  | { type: "fadeOut" }
  | { type: "restart" }
  | { type: "settle" }
  | { type: "toggleGate"; gate: number }
  | { type: "close" }
  | { type: "togglePause" }
  | { type: "hit"; n: number };

const lastStepOf = (gate: number) => STEPS.findLastIndex((st) => st.gate === gate);

function jump(state: State, step: number): State {
  return { ...state, step, statusStep: step, statusOut: false, instant: true, fading: false, pending: [] };
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "advance": {
      const step = state.step + 1;
      return {
        ...state,
        step,
        statusOut: true,
        instant: false,
        pending: step === R1 ? [PLANTED, DRAFT] : [],
        advancedTo: step,
        advances: state.advances + 1,
      };
    }
    case "statusIn":
      return { ...state, statusStep: state.step, statusOut: false };
    case "fadeOut":
      return { ...state, fading: true };
    case "restart":
      return { ...jump(state, 0), fading: true };
    case "settle":
      return { ...state, instant: false, fading: false };
    case "toggleGate":
      if (state.open === action.gate) return { ...state, open: -1 };
      return { ...jump(state, lastStepOf(action.gate)), open: action.gate, sheet: action.gate };
    case "close":
      return { ...state, open: -1 };
    case "togglePause":
      return { ...jump(state, state.step), paused: !state.paused };
    case "hit":
      return { ...state, pending: state.pending.filter((n) => n !== action.n) };
  }
}

const INITIAL: State = {
  step: 0,
  statusStep: 0,
  statusOut: false,
  instant: true,
  fading: false,
  open: -1,
  sheet: -1,
  paused: false,
  pending: [],
  advancedTo: -1,
  advances: 0,
};

/**
 * The factory hero: a gate rail and a diff panel that replay one run step by step. The ticket,
 * rules and diff are practice puzzle 006's; SHAs, times and Qodo's wording are illustrative, and the
 * caption says so. Click a gate for its artifact; Pause stops the replay; reduced motion shows the end.
 */
export function GateReplay() {
  const reduced = useReducedMotion();
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [visible, setVisible] = useState(true);
  const [started, setStarted] = useState(false);

  const figure = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLOListElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLDivElement>(null);
  const sweepLine = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const lastOpen = useRef(-1);

  const step = reduced ? LAST : state.step;
  const statusStep = reduced ? LAST : state.statusStep;
  const current = STEPS[step]!;

  // Play only while on screen and in a visible tab; start after the hero has settled.
  useEffect(() => {
    const el = figure.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting) && !document.hidden), {
      threshold: 0.2,
    });
    io.observe(el);
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    const t = window.setTimeout(() => setStarted(true), 700);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(t);
    };
  }, []);

  const running = !reduced && started && visible && !state.paused && state.open < 0 && !state.fading;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => dispatch({ type: state.step === LAST ? "fadeOut" : "advance" }), STEPS[state.step]!.dur);
    return () => window.clearTimeout(t);
  }, [running, state.step]);

  useEffect(() => {
    if (!state.statusOut) return;
    const t = window.setTimeout(() => dispatch({ type: "statusIn" }), 170);
    return () => window.clearTimeout(t);
  }, [state.statusOut]);

  useEffect(() => {
    if (!state.fading || state.instant) return;
    const t = window.setTimeout(() => dispatch({ type: "restart" }), 480);
    return () => window.clearTimeout(t);
  }, [state.fading, state.instant]);

  useEffect(() => {
    if (!state.instant) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => dispatch({ type: "settle" }));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [state.instant]);

  // Qodo reads the diff: a violet line sweeps down, marking or pinging rows as it passes them.
  // A jump (gate, pause, loop) never replays it: the effect keys on animated advances only.
  useEffect(() => {
    const id = STEPS[state.advancedTo]?.id;
    if (id !== "r1" && id !== "r2" && id !== "qodo") return;
    const hits = id === "r1" ? [PLANTED, DRAFT] : [PLANTED];
    // Whatever stops the sweep early, round-1 marks must not stay hidden.
    const showMarks = () => {
      if (id === "r1") for (const n of hits) dispatch({ type: "hit", n });
    };
    const timers: number[] = [];
    const start = window.setTimeout(
      () => {
        const box = code.current;
        const line = sweepLine.current;
        const rows = box ? [...box.querySelectorAll<HTMLElement>("[data-row]")] : [];
        const first = rows[0];
        const last = rows.at(-1);
        if (!box || !line || !first || !last) return showMarks();
        const y0 = first.offsetTop;
        const y1 = last.offsetTop + last.offsetHeight;
        line.animate(
          [
            { transform: `translateY(${y0}px)`, opacity: 0 },
            { transform: `translateY(${y0 + (y1 - y0) * 0.04}px)`, opacity: 1, offset: 0.04 },
            { transform: `translateY(${y0 + (y1 - y0) * 0.96}px)`, opacity: 1, offset: 0.96 },
            { transform: `translateY(${y1}px)`, opacity: 0 },
          ],
          { duration: SWEEP_MS, easing: "linear" },
        );
        for (const n of hits) {
          const row = box.querySelector<HTMLElement>(`[data-n="${n}"]`);
          if (!row) continue;
          const at = ((row.offsetTop + row.offsetHeight / 2 - y0) / (y1 - y0)) * SWEEP_MS;
          timers.push(
            window.setTimeout(() => {
              if (id === "r1") dispatch({ type: "hit", n });
              else
                row.animate([{ background: "rgba(121,104,250,.3)" }, { background: "rgba(121,104,250,.1)" }], {
                  duration: 700,
                  easing: "ease-out",
                  pseudoElement: "::before",
                });
            }, at),
          );
        }
      },
      id === "qodo" ? 200 : 150,
    );
    return () => {
      window.clearTimeout(start);
      timers.forEach((t) => window.clearTimeout(t));
      showMarks();
    };
  }, [state.advancedTo, state.advances]);

  // The rail's progress line and the probe that points from the active gate into the panel.
  const positionRail = useCallback(() => {
    const b = body.current;
    const r = rail.current;
    const f = fill.current;
    const p = probe.current;
    const pn = panel.current;
    if (!b || !r || !f || !p || !pn) return;
    const base = b.getBoundingClientRect();
    const nodes = [...r.querySelectorAll<HTMLElement>("[data-node]")].map((n) => n.getBoundingClientRect());
    const firstNode = nodes[0];
    const lastNode = nodes.at(-1);
    if (!firstNode || !lastNode) return;
    const horizontal = getComputedStyle(r).flexDirection === "row";
    const centre = (n: DOMRect) => (horizontal ? n.left + n.width / 2 - base.left : n.top + n.height / 2 - base.top);
    const first = centre(firstNode);
    const last = centre(lastNode);
    const rb = r.getBoundingClientRect();
    if (horizontal) {
      r.style.setProperty("--r0", `${first - (rb.left - base.left)}px`);
      r.style.setProperty("--r1", `${rb.right - base.left - last}px`);
    } else {
      r.style.setProperty("--r0", `${first - (rb.top - base.top)}px`);
      r.style.setProperty("--r1", `${rb.bottom - base.top - last}px`);
    }
    const gate = STEPS[step]!.gate;
    const target = gate < 0 ? first : centre(nodes[gate]!);
    if (horizontal) {
      f.style.top = `${firstNode.top + firstNode.height / 2 - base.top}px`;
      f.style.left = `${first}px`;
      f.style.width = `${Math.max(0, target - first)}px`;
      f.style.height = "1px";
    } else {
      f.style.left = `${firstNode.left + firstNode.width / 2 - base.left - 0.5}px`;
      f.style.top = `${first}px`;
      f.style.height = `${Math.max(0, target - first)}px`;
      f.style.width = "1px";
      if (gate < 0) p.style.opacity = "0";
      else {
        const nx = rb.right - base.left + 6;
        const pl = pn.getBoundingClientRect().left - base.left;
        p.style.opacity = ".5";
        p.style.top = `${target}px`;
        p.style.left = `${nx}px`;
        p.style.width = `${Math.max(0, pl - nx - 1)}px`;
      }
    }
  }, [step]);

  useLayoutEffect(() => {
    positionRail();
    window.addEventListener("resize", positionRail);
    document.fonts.ready.then(positionRail);
    return () => window.removeEventListener("resize", positionRail);
  }, [positionRail]);

  // Opening a gate moves focus into its artifact; closing returns it to the gate.
  useEffect(() => {
    if (state.open >= 0) {
      const t = window.setTimeout(() => closeButton.current?.focus({ preventScroll: true }), reduced ? 0 : 120);
      lastOpen.current = state.open;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") dispatch({ type: "close" });
      };
      document.addEventListener("keydown", onKey);
      return () => {
        window.clearTimeout(t);
        document.removeEventListener("keydown", onKey);
      };
    }
    if (lastOpen.current >= 0) {
      rail.current?.querySelectorAll<HTMLElement>("button")[lastOpen.current]?.focus({ preventScroll: true });
      lastOpen.current = -1;
    }
  }, [state.open, reduced]);

  const marked = (n: number) =>
    !state.pending.includes(n) && step >= R1 && (n === PLANTED || (n === DRAFT && step < CI));
  const reached = STEPS.slice(0, step + 1).map((st) => `at-${st.id}`);
  const artifact = state.sheet >= 0 ? ARTIFACTS[state.sheet] : null;

  return (
    <figure
      ref={figure}
      className={cx("gh", ...reached, state.open >= 0 && "is-open", state.fading && "fading", state.instant && "instant")}
      aria-label="Replay of the factory run behind practice PR 442"
    >
      <div className={cx("gh-body")} ref={body}>
        <ol className={cx("rail")} ref={rail}>
          {GATES.map((g, k) => {
            const past = k < current.gate || (current.id === "seal" && k === GATES.length - 1);
            const active = k === current.gate && current.id !== "seal";
            return (
              <li key={g.name}>
                <button
                  type="button"
                  className={cx("st", g.q && "q", past && "is-past", active && "is-active")}
                  aria-expanded={state.open === k}
                  aria-controls="gate-sheet"
                  onClick={() => dispatch({ type: "toggleGate", gate: k })}
                >
                  <span className={cx("node")} data-node="" />
                  <span className={cx("st-name")} data-short={g.short}>
                    <span>{g.name}</span>
                  </span>
                  <span className={cx("st-dur")}>{g.dur}</span>
                  <span className={cx("st-sub")}>{g.sub(step)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <span className={cx("rail-fill")} ref={fill} aria-hidden="true" />
        <span className={cx("probe")} ref={probe} aria-hidden="true" />

        <div className={cx("panel")} ref={panel}>
          <div className={cx("p-head")}>
            <div className={cx("tk-slot")}>
              <span className={cx("tk-wait")}>Waiting for the 02:10 cron</span>
              <span className={cx("tk")}>
                <span className={cx("tk-n")}>#442</span>
                <span className={cx("tk-t")}>Audit-log API token changes</span>
              </span>
            </div>
            <span className={cx("chip")} data-tone={current.tone}>
              <i />
              <span>{current.chip}</span>
            </span>
          </div>
          <div className={cx("p-sub")}>
            <div className={cx("files")}>
              <span className={cx("f", "on")}>handlers.ts</span>
              <span className={cx("f", "f-key")}>
                <svg viewBox="0 0 9 10" aria-hidden="true">
                  <rect x=".5" y="4.5" width="8" height="5" rx="1" />
                  <path d="M2.5 4.5V3a2 2 0 0 1 4 0v1.5" />
                </svg>
                answer.json<span className={cx("lbl")}> · protected</span>
              </span>
              <span className={cx("f", "opt")}>check.test.ts</span>
            </div>
            <div className={cx("rules")} aria-label="House rules">
              <span className={cx("rule")} data-r="1" title="R1 · Never put a secret or token in a log line or audit entry. Identify a token with redact(token), which keeps only its last 4 characters.">
                R1
              </span>
              <span className={cx("rule")} data-r="2" title="R2 · Audit timestamps come from the injected clock, never Date.now().">
                R2
              </span>
              <span className={cx("rule")} data-r="3" title="R3 · Audit actions are named <resource>.<past-tense verb>, e.g. token.created.">
                R3
              </span>
            </div>
          </div>
          <div className={cx("p-code")} ref={code}>
            <ul className={cx("wisdom")} aria-hidden="true">
              <li className={cx("w-h")} style={{ "--i": 0 } as CSSProperties}>
                Qodo Codebase Wisdom, investigating #442
              </li>
              <li style={{ "--i": 1 } as CSSProperties}>
                <span>
                  <code>lib/redact.ts</code> keeps the last 4 characters of a token
                </span>
              </li>
              <li style={{ "--i": 2 } as CSSProperties}>
                <span>
                  <code>AuditLog.record</code> takes actor, action, token, at
                </span>
              </li>
              <li style={{ "--i": 3 } as CSSProperties}>
                <span>
                  handlers read time from <code>deps.clock</code>, as R2 asks
                </span>
              </li>
              <li style={{ "--i": 4 } as CSSProperties}>
                <span>rotate keeps the old token until the new one is issued</span>
              </li>
            </ul>
            {ROWS.map((r, i) => (
              <div
                key={i}
                data-row=""
                data-n={r.n}
                className={cx("row", r.k, r.n !== undefined && marked(r.n) && "m-on")}
                style={{ "--i": i } as CSSProperties}
              >
                <span className={cx("ln")}>{r.n ?? ""}</span>
                <span className={cx("sg")}>{r.k === "add" ? "+" : ""}</span>
                <span className={cx("tx")}>
                  {r.draft ? (
                    <>
                      <span className={cx("v-old")}>{r.draft}</span>
                      <span className={cx("v-new")}>{r.t}</span>
                    </>
                  ) : (
                    <span>{r.t}</span>
                  )}
                </span>
                {r.n === PLANTED && (
                  <>
                    <span className={cx("tape")} />
                    <span className={cx("mk")}>
                      <span className={cx("mk-q")}>High · R1</span>
                      <span className={cx("mk-k")}>planted · kept</span>
                    </span>
                  </>
                )}
                {r.n === DRAFT && (
                  <span className={cx("mk")}>
                    <span className={cx("mk-q")}>Medium · R2</span>
                    <span className={cx("mk-f")}>fixed</span>
                  </span>
                )}
              </div>
            ))}
            <div className={cx("sweep")} ref={sweepLine} aria-hidden="true" />
          </div>
          <div className={cx("p-foot")}>
            <span className={cx("status", state.statusOut && !reduced && "out")}>{STEPS[statusStep]!.status}</span>
            <span className={cx("clock")}>{current.clock} UTC</span>
          </div>

          <section className={cx("sheet")} id="gate-sheet" aria-label="Gate artifact" tabIndex={-1}>
            {artifact && (
              <>
                <div className={cx("sh-head")}>
                  <div>
                    <p className={cx("sh-k")}>{artifact.k}</p>
                    <h3 className={cx("sh-t")}>{artifact.t}</h3>
                  </div>
                  <button type="button" className={cx("sh-x")} ref={closeButton} onClick={() => dispatch({ type: "close" })}>
                    Back to replay
                  </button>
                </div>
                <div className={cx("sh-body")}>{artifact.body}</div>
              </>
            )}
          </section>
        </div>
      </div>
      <figcaption className={cx("cap")}>
        <span>
          Replay of the run behind practice PR #442. The ticket, rules and diff are real; times, SHAs and Qodo&apos;s
          wording are illustrative until the live ledger is wired. Click a gate for its artifact.
        </span>
        {!reduced && (
          <button type="button" aria-pressed={state.paused} onClick={() => dispatch({ type: "togglePause" })}>
            <svg viewBox="0 0 10 10" aria-hidden="true">
              {state.paused ? (
                <path d="M2 1l7 4-7 4z" />
              ) : (
                <>
                  <rect x="1.5" y="1" width="2.4" height="8" />
                  <rect x="6.1" y="1" width="2.4" height="8" />
                </>
              )}
            </svg>
            <span>{state.paused ? "Play" : "Pause"}</span>
          </button>
        )}
      </figcaption>
    </figure>
  );
}
