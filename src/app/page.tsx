import { io } from "next/cache";
import { Suspense } from "react";
import { GuessBoard } from "@/components/GuessBoard";
import { dailyPuzzle } from "@/server/puzzles";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-neutral-500">Mothtape · today&apos;s pull request</p>
        <h1 className="text-3xl font-semibold tracking-tight">One PR. One problem. Find it before Qodo does.</h1>
      </header>
      <Suspense fallback={<p className="text-neutral-500">Loading today&apos;s pull request…</p>}>
        <TodayPR />
      </Suspense>
    </main>
  );
}

/** The daily PR depends on today's UTC date, so it renders per request. */
async function TodayPR() {
  await io();
  const puzzle = dailyPuzzle();
  return (
    <>
      {!puzzle ? (
        <p>No pull request today. Come back tomorrow.</p>
      ) : (
        <>
          <section aria-labelledby="ticket-heading" className="rounded-md border border-neutral-200 p-4 dark:border-neutral-800">
            <p className="font-mono text-xs text-neutral-500">
              #{puzzle.ticket.number} · {puzzle.date} · {puzzle.difficulty}
            </p>
            <h2 id="ticket-heading" className="mt-1 text-xl font-medium">
              {puzzle.ticket.title}
            </h2>
            <p className="mt-2 text-neutral-700 dark:text-neutral-300">{puzzle.ticket.body}</p>
            <h3 className="mt-4 text-sm font-medium">Acceptance criteria</h3>
            <ol className="mt-1 list-decimal pl-5 text-sm">
              {puzzle.ticket.acceptance.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="rules-heading" className="rounded-md border border-neutral-200 p-4 dark:border-neutral-800">
            <h2 id="rules-heading" className="text-sm font-medium">
              House rules
            </h2>
            <ul className="mt-1 text-sm">
              {puzzle.rules.map((r) => (
                <li key={r.id}>
                  <span className="font-mono text-neutral-500">{r.id}</span> {r.text}
                </li>
              ))}
            </ul>
          </section>

          <GuessBoard puzzleId={puzzle.id} diff={puzzle.diff} />
        </>
      )}
    </>
  );
}
