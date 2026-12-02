import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { classNames } from "@/components/cx";
import { GuessBoard } from "@/components/play/GuessBoard";
import { HouseRules } from "@/components/play/HouseRules";
import s from "@/components/play/play.module.css";
import { TicketCard } from "@/components/play/TicketCard";
import { playPuzzle } from "@/server/puzzles";

const cx = classNames(s);

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  await io();
  const found = playPuzzle((await searchParams).puzzle);
  const isToday = found.status === "ok" && found.isToday;
  return {
    title: isToday ? "Today's PR" : "Play a pull request",
    description: "A pull request hides one problem. Find the line and name the kind of problem in three tries.",
  };
}

export default function PlayPage({ searchParams }: { searchParams: Search }) {
  return (
    <main className={cx("wrap", "page")}>
      <Suspense fallback={<p className={cx("status")}>Loading the pull request…</p>}>
        <TodayPR searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The PR depends on today's UTC date and the query, so it renders per request. */
async function TodayPR({ searchParams }: { searchParams: Search }) {
  await io();
  const found = playPuzzle((await searchParams).puzzle);
  if (found.status === "not_found") notFound();
  if (found.status === "none") {
    return (
      <>
        <h1 className={cx("title")}>No pull request today.</h1>
        <p className={cx("intro")}>Come back tomorrow.</p>
      </>
    );
  }
  const { puzzle, isToday } = found;
  return (
    <>
      <header>
        <p className={cx("kicker")}>
          <span>
            {isToday ? "Today's PR" : "PR"} #{puzzle.ticket.number}
          </span>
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
        <GuessBoard puzzleId={puzzle.id} diff={puzzle.diff} isToday={isToday} />
      </div>
    </>
  );
}
