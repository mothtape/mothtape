"use client";

import { useEffect, useState } from "react";
import type { DiffFile, DiffLine } from "@/core/diff";
import type { FindingType, Verdict } from "@/core/puzzle";
import { MAX_TRIES } from "@/core/tries";

const TYPE_LABELS: Record<FindingType, string> = {
  bug: "Bug",
  rule: "Rule violation",
  requirement: "Requirement gap",
};

type Pick = { file: string; line: number };
type Reveal = { answer: Pick & { type: FindingType }; explanation: string; fix: string };
type Attempts = { triesLeft: number; solved: boolean };

function rowClass(line: DiffLine, selected: boolean, answer: boolean): string {
  const base = "grid grid-cols-[3.5rem_3.5rem_1.25rem_1fr] font-mono text-[13px] leading-6 text-left w-full";
  const tone =
    line.kind === "add"
      ? "bg-emerald-500/10"
      : line.kind === "del"
        ? "bg-rose-500/10 text-neutral-500"
        : line.kind === "hunk"
          ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
          : "";
  const ring = answer
    ? "outline outline-2 outline-amber-500"
    : selected
      ? "outline outline-2 outline-neutral-900 dark:outline-neutral-100"
      : "";
  return `${base} ${tone} ${ring}`;
}

type BoardProps = { puzzleId: string; diff: DiffFile[] };

/**
 * Every piece of board state belongs to one puzzle. Cache Components keeps `/` mounted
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
  const done = reveal !== null || solvedEarlier || left <= 0;

  async function submit() {
    if (!pick || !type || done) return;
    setBusy(true);
    setError(null);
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

  return (
    <section aria-labelledby="diff-heading" className="flex flex-col gap-4">
      <h2 id="diff-heading" className="text-sm font-medium uppercase tracking-wide text-neutral-500">
        Files changed
      </h2>
      {diff.map((file) => (
        <div key={file.path} className="overflow-x-auto rounded-md border border-neutral-200 dark:border-neutral-800">
          <div className="border-b border-neutral-200 px-3 py-2 font-mono text-xs dark:border-neutral-800">{file.path}</div>
          <ol>
            {file.lines.map((line, i) => {
              const selectable = line.newNo !== null && !done;
              const selected = pick?.file === file.path && pick.line === line.newNo;
              const isAnswer = reveal?.answer.file === file.path && reveal.answer.line === line.newNo;
              const marker = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
              const content = (
                <>
                  <span className="select-none pr-2 text-right text-neutral-400">{line.oldNo ?? ""}</span>
                  <span className="select-none pr-2 text-right text-neutral-400">{line.newNo ?? ""}</span>
                  <span className="select-none text-neutral-400">{line.kind === "hunk" ? "" : marker}</span>
                  <span className="whitespace-pre">{line.text}</span>
                </>
              );
              return (
                <li key={i}>
                  {selectable ? (
                    <button
                      type="button"
                      className={rowClass(line, selected, isAnswer) + " cursor-pointer hover:bg-amber-500/10"}
                      aria-pressed={selected}
                      aria-label={`${file.path} line ${line.newNo}`}
                      data-line={line.newNo}
                      onClick={() => setPick({ file: file.path, line: line.newNo! })}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className={rowClass(line, false, isAnswer)}>{content}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}

      <fieldset disabled={done} className="flex flex-wrap items-center gap-2">
        <legend className="mb-2 text-sm text-neutral-500">
          {pick ? `Line ${pick.line} in ${pick.file}. What is wrong with it?` : "Click the line where the problem is."}
        </legend>
        {(Object.keys(TYPE_LABELS) as FindingType[]).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => setType(t)}
            className={`rounded-full border px-3 py-1 text-sm ${
              type === t ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-black" : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            {TYPE_LABELS[t]}
          </button>
        ))}
        <button
          type="button"
          onClick={submit}
          disabled={!pick || !type || busy || done}
          className="ml-auto rounded-md bg-amber-500 px-4 py-1.5 text-sm font-medium text-black disabled:opacity-40"
        >
          Tape it ({left} left)
        </button>
      </fieldset>

      <div aria-live="polite" className="text-sm">
        {error && <p className="text-rose-600">{error}</p>}
        {last && !reveal && <p>{last.lineHit ? "Right line, wrong kind of problem." : "Not this line."}</p>}
        {!reveal && solvedEarlier && <p>You already solved this one. A new pull request opens tomorrow.</p>}
        {!reveal && !solvedEarlier && left <= 0 && <p>No tries left. A new pull request opens tomorrow.</p>}
        {reveal && (
          <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-4">
            <p className="font-medium">Solved in {reveal.tries} {reveal.tries === 1 ? "try" : "tries"}.</p>
            <p className="mt-1">
              {TYPE_LABELS[reveal.answer.type]} at {reveal.answer.file}:{reveal.answer.line}. {reveal.explanation}
            </p>
            <p className="mt-2 font-mono text-xs">Fix: {reveal.fix}</p>
          </div>
        )}
      </div>
    </section>
  );
}
