import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { classNames } from "@/components/cx";
import { GuessBoard } from "@/components/play/GuessBoard";
import { HouseRules } from "@/components/play/HouseRules";
import s from "@/components/play/play.module.css";
import { TicketCard } from "@/components/play/TicketCard";
import { dailyPuzzle } from "@/server/puzzles";

const cx = classNames(s);

export const metadata: Metadata = {
  title: "Today's PR",
  description: "Today's pull request hides one problem. Find the line and name the kind of problem in three tries.",
};

export default function PlayPage() {
  return (
    <main className={cx("wrap", "page")}>
      <Suspense fallback={<p className={cx("status")}>Loading today&apos;s pull request…</p>}>
        <TodayPR />
      </Suspense>
    </main>
  );
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The daily PR depends on today's UTC date, so it renders per request. */
async function TodayPR() {
  await io();
  const puzzle = dailyPuzzle();
  if (!puzzle) {
    return (
      <>
        <h1 className={cx("title")}>No pull request today.</h1>
        <p className={cx("intro")}>Come back tomorrow.</p>
      </>
    );
  }
  return (
    <>
      <header>
        <p className={cx("kicker")}>
          <span>Today&apos;s PR #{puzzle.ticket.number}</span>
          {puzzle.date && <span>{DAY.format(new Date(`${puzzle.date}T00:00:00Z`))}</span>}
          <span>{puzzle.difficulty}</span>
          <span>{puzzle.language}</span>
        </p>
        <h1 className={cx("title")}>{puzzle.ticket.title}</h1>
        <p className={cx("intro")}>
          One line in this pull request hides the problem: a bug, a broken house rule or a missed requirement. Pick
          the line, name the kind of problem, and tape it. You get three tries.
        </p>
      </header>
      <div className={cx("layout")}>
        <aside className={cx("brief")} aria-label="Ticket and house rules">
          <TicketCard ticket={puzzle.ticket} />
          <HouseRules rules={puzzle.rules} />
        </aside>
        <GuessBoard puzzleId={puzzle.id} diff={puzzle.diff} />
      </div>
    </>
  );
}
