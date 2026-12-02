"use client";

import { useEffect, useRef } from "react";
import { classNames } from "../cx";
import { startHeroBoard } from "./heroEngine";
import s from "./landing.module.css";
import type { HeroRow } from "./trails";

const cx = classNames(s);

export type HeroBoardProps = {
  /** The pull request's ticket number and title, and the file the window shows. */
  ticket: number;
  title: string;
  file: string;
  /** The rows the board shows. */
  rows: HeroRow[];
};

/**
 * The landing hero: today's pull request under four SAMPLE reading paths (generated, never
 * players), Qodo's pass in its own lane, and the visitor's own pointer path on top. The board
 * takes no answer: today's is secret until a solving guess, and so is every practice puzzle's,
 * since those can be played at any time. No line is pinned, taped or named.
 */
export function HeroBoard({ ticket, title, file, rows }: HeroBoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!board.current || !field.current || !canvas.current || !hit.current) return;
    // No chip and no target: the engine tapes nothing and the paths gather below the code.
    return startHeroBoard(
      {
        board: board.current,
        field: field.current,
        canvas: canvas.current,
        hit: hit.current,
        chip: null,
        chipName: null,
        chipStat: null,
      },
      rows,
      null,
    );
  }, [rows]);

  return (
    <div className={cx("board")} ref={board} data-testid="hero-board">
      <div className={cx("bhead")}>
        <span>
          <b>Today&apos;s PR #{ticket}</b>{" "}
          <span className={cx("paths")}>
            <i aria-hidden="true" />
            four sample reading paths
          </span>
        </span>
        <span className={cx("qh")}>
          <i aria-hidden="true" />
          Qodo&apos;s pass
        </span>
      </div>
      <div className={cx("field")} ref={field}>
        <canvas className={cx("cv")} ref={canvas} aria-hidden="true" />
        <div className={cx("hit")} ref={hit} />
      </div>
      <p className={cx("bfoot")}>
        Sample reading paths, generated for this preview and replayed 8&times; faster; move your pointer over the
        code to draw your own. Today&apos;s PR #{ticket}, {title}, {file}. The paths mark no line: finding it is
        the game.
      </p>
      <p className="sr">
        Animation over the real diff of today&apos;s pull request {ticket}. Four sample reading paths wander down the
        code, pause on lines and gather below it, without marking any line. In a lane on the right, a violet line
        shows Qodo&apos;s pass: one straight read down the diff. Move your pointer over the code to draw your own
        path.
      </p>
    </div>
  );
}
