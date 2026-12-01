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
 * Picks the hero's pull request per request (without a practice puzzle it is today's) and hands
 * the board only the window of rows it draws. A pin, and with it an answer, exists only for a
 * practice puzzle.
 */
export async function HeroBoardLoader() {
  await io();
  const hero = heroPuzzle();
  if (!hero) return null;

  const { puzzle, pin } = hero;
  const file = pin
    ? puzzle.diff.find((f) => f.path === pin.file)
    : puzzle.diff.reduce<DiffFile | undefined>((best, f) => (!best || added(f) > added(best) ? f : best), undefined);
  if (!file) return null;

  const rows = toHeroRows(file.lines);
  const pinRow = pin ? rows.findIndex((r) => r.kind !== "del" && r.no === pin.line) : -1;
  const target = pinRow === -1 ? null : pinRow;
  const start = heroWindow(rows, target);

  return (
    <HeroBoard
      ticket={puzzle.ticket.number}
      title={puzzle.ticket.title}
      file={file.path}
      rows={rows.slice(start, start + WINDOW_ROWS)}
      pin={pin && target !== null ? { row: target - start, line: pin.line, type: pin.type } : null}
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
