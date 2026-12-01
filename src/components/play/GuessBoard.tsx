"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { DiffFile, DiffLine } from "@/core/diff";
import { FINDING_LABELS } from "@/core/labels";
import type { FindingType, Verdict } from "@/core/puzzle";
import { MAX_TRIES } from "@/core/tries";
import { CodeLine } from "../CodeLine";
import { classNames } from "../cx";
import { useReducedMotion } from "../useReducedMotion";
import s from "./play.module.css";

const cx = classNames(s);

type Pick = { file: string; line: number };
type Reveal = { answer: Pick & { type: FindingType }; explanation: string; fix: string };
type Attempts = { triesLeft: number; solved: boolean };

const MARKERS: Record<DiffLine["kind"], string> = { add: "+", del: "-", ctx: " ", hunk: "" };
const TYPES = Object.keys(FINDING_LABELS) as FindingType[];

type BoardProps = { puzzleId: string; diff: DiffFile[] };

/**
 * Every piece of board state belongs to one puzzle. Cache Components keeps `/play` mounted
 * across navigations and refreshes, so a new puzzleId arrives as a prop change; keying
 * by it gives the new puzzle a fresh board instead of the old one's tries and reveal.
 */
export function GuessBoard(props: BoardProps) {
  return <Board key={props.puzzleId} {...props} />;
}

function Board({ puzzleId, diff }: BoardProps) {
  const [pick, setPick] = useState<Pick | null>(null);
  const [type, setType] = useState<FindingType | null>(null);
  const [last, setLast] = useState<Verdict | null>(null);
  /** The server owns the budget; null until it has told us. */
  const [triesLeft, setTriesLeft] = useState<number | null>(null);
  const [solvedEarlier, setSolvedEarlier] = useState(false);
  const [reveal, setReveal] = useState<(Reveal & { tries: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Ask for the real budget, so a reload does not hand out fresh tries on screen.
  useEffect(() => {
    let current = true;
    fetch(`/api/attempts?puzzleId=${puzzleId}`)
      .then((res) => (res.ok ? (res.json() as Promise<Attempts>) : null))
      .then((json) => {
        if (!current || !json) return;
        setTriesLeft((t) => t ?? json.triesLeft); // a guess answered meanwhile is newer
        setSolvedEarlier(json.solved);
      })
      .catch(() => {
        // The first guess reports the budget too, and the server enforces it either way.
      });
    return () => {
      current = false;
    };
  }, [puzzleId]);

  const left = triesLeft ?? MAX_TRIES;
  const solved = reveal !== null || solvedEarlier;
  const done = solved || left <= 0;

  // When a guess ends the round, its controls are disabled under the player's focus. Move focus
  // (and the view) to the outcome instead: the explanation, or the note that no tries are left.
  // Only a guess arms this, so a reload of a finished puzzle never steals focus or scrolls.
  const uid = useId();
  const revealCard = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const guessEnded = useRef(false);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!done || !guessEnded.current) return;
    guessEnded.current = false;
    const target = revealCard.current ?? feedback.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
  }, [done, reducedMotion]);

  async function submit() {
    if (!pick || !type || done) return;
    setBusy(true);
    setError(null);
    guessEnded.current = true;
    try {
      const res = await fetch("/api/guess", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ puzzleId, file: pick.file, line: pick.line, type }),
      });
      const json = await res.json();
      if (res.status === 403 && json.error === "no_tries_left") {
        setTriesLeft(0);
        return;
      }
      if (!res.ok) {
        setError(json.error === "invalid_line" ? "Pick a line that exists after the change." : "Something went wrong.");
        return;
      }
      setTriesLeft(json.triesLeft);
      setLast(json.verdict);
      // Only misses spend tries, so the solving guess is the misses so far plus one.
      if (json.reveal) setReveal({ ...json.reveal, tries: MAX_TRIES - json.triesLeft + 1 });
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const misses = MAX_TRIES - left;
  return (
    <section aria-labelledby="diff-heading" className={cx("board")}>
      <div className={cx("boardHead")}>
        <h2 id="diff-heading">Files changed</h2>
        <span>
          {diff.length} {diff.length === 1 ? "file" : "files"}
        </span>
      </div>

      <div className={cx("files")}>
        {diff.map((file, fi) => (
          <div key={file.path} className={cx("file")}>
            <div className={cx("path")}>{file.path}</div>
            <div className={cx("scroll")}>
              <ol className={cx("lines")}>
                {file.lines.map((line, i) => {
                  const selectable = line.newNo !== null && !done;
                  const selected = pick?.file === file.path && pick.line === line.newNo;
                  const isAnswer = reveal?.answer.file === file.path && reveal.answer.line === line.newNo;
                  const rowClass = cx("row", line.kind, selected && "picked", isAnswer && "taped");
                  const codeId = `${uid}-${fi}-${i}`;
                  const content = (
                    <>
                      <span className={cx("no")}>{line.oldNo ?? ""}</span>
                      <span className={cx("no")}>{line.newNo ?? ""}</span>
                      <span className={cx("mk")}>{MARKERS[line.kind]}</span>
                      <span id={codeId}>{line.text}</span>
                      {isAnswer && reveal && <span className={cx("pin")}>{FINDING_LABELS[reveal.answer.type]}</span>}
                    </>
                  );
                  return (
                    <li key={i}>
                      {selectable ? (
                        <button
                          type="button"
                          className={rowClass}
                          aria-pressed={selected}
                          aria-label={`${file.path} line ${line.newNo}`}
                          aria-describedby={codeId}
                          data-line={line.newNo}
                          onClick={() => setPick({ file: file.path, line: line.newNo! })}
                        >
                          {content}
                        </button>
                      ) : (
                        <div className={rowClass}>{content}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        ))}
      </div>

      <div className={cx("bar")}>
        <fieldset disabled={done} className={cx("fieldset")}>
          <legend className={cx("prompt")}>
            {pick ? (
              <>
                <b>
                  Line {pick.line} in {pick.file}.
                </b>{" "}
                What is wrong with it?
              </>
            ) : (
              "Click the line where the problem is."
            )}
          </legend>
          <div className={cx("controls")}>
            {TYPES.map((t) => (
              <button key={t} type="button" className={cx("type")} aria-pressed={type === t} onClick={() => setType(t)}>
                {FINDING_LABELS[t]}
              </button>
            ))}
            <div className={cx("end")}>
              <span className={cx("rings")} aria-hidden="true">
                {Array.from({ length: MAX_TRIES }, (_, i) => (
                  <i key={i} className={cx(i < misses && "x", solved && i === misses && "f")} />
                ))}
              </span>
              <button
                type="button"
                onClick={submit}
                disabled={!pick || !type || busy || done}
                className={cx("btn", "tape")}
              >
                Tape it ({left} left)
              </button>
            </div>
          </div>
        </fieldset>
        <div role="status" className={cx("feedback")} ref={feedback} tabIndex={-1}>
          {error && <p className={cx("note")}>{error}</p>}
          {last && !reveal && (
            <p className={cx("note")}>{last.lineHit ? "Right line, wrong kind of problem." : "Not this line."}</p>
          )}
          {!reveal && solvedEarlier && (
            <p className={cx("note")}>You already solved this one. A new pull request opens tomorrow.</p>
          )}
          {!reveal && !solvedEarlier && left <= 0 && (
            <p className={cx("note")}>No tries left. A new pull request opens tomorrow.</p>
          )}
        </div>
      </div>

      {/* Outside the sticky bar, so the explanation never covers the diff. */}
      <div aria-live="polite">
        {reveal && (
          <div className={cx("reveal")} ref={revealCard} tabIndex={-1}>
            <div className={cx("revealHead")}>
              <p className={cx("revealTitle")}>
                Solved in {reveal.tries} {reveal.tries === 1 ? "try" : "tries"}.
              </p>
              <p className={cx("revealWhere")}>
                {FINDING_LABELS[reveal.answer.type]} at{" "}
                <code>
                  {reveal.answer.file}:{reveal.answer.line}
                </code>
              </p>
            </div>
            <div className={cx("revealBody")}>
              <p className={cx("explanation")}>{reveal.explanation}</p>
              <p className={cx("fixLabel")}>The fix</p>
              <CodeLine n={reveal.answer.line} mark="+" tone="add">
                {reveal.fix}
              </CodeLine>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
