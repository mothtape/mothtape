import { io } from "next/cache";
import type { DiffFile } from "@/core/diff";
import { heroPuzzle } from "@/server/puzzles";
import { classNames } from "../cx";
import { HeroBoard } from "./HeroBoard";
import s from "./landing.module.css";
import { heroWindow, toHeroRows, WINDOW_ROWS } from "./trails";

const cx = classNames(s);

const added = (f: DiffFile) => f.lines.filter((l) => l.kind === "add").length;

/**
 * Picks today's pull request per request and hands the board only the window of rows it draws,
 * from the file with the most added lines. Nothing of an answer is read here: no line is pinned,
 * taped or named. Before the first puzzle day there is no hero.
 */
export async function HeroBoardLoader() {
  await io();
  const puzzle = heroPuzzle();
  if (!puzzle) return null;

  const file = puzzle.diff.reduce<DiffFile | undefined>(
    (best, f) => (!best || added(f) > added(best) ? f : best),
    undefined,
  );
  if (!file) return null;

  const rows = toHeroRows(file.lines);
  const start = heroWindow(rows, null);

  return (
    <HeroBoard
      ticket={puzzle.ticket.number}
      title={puzzle.ticket.title}
      file={file.path}
      rows={rows.slice(start, start + WINDOW_ROWS)}
    />
  );
}

/** Holds the board's place while the request-time data streams in. */
export function HeroBoardFallback() {
  return (
    <div className={cx("board")} aria-hidden="true">
      <div className={cx("bhead")}>&nbsp;</div>
      <div className={cx("field")} />
    </div>
  );
}
