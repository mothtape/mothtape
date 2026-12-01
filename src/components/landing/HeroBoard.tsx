"use client";

import { useEffect, useRef } from "react";
import { FINDING_LABELS } from "@/core/labels";
import type { FindingType } from "@/core/puzzle";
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
  /**
   * Only for a practice puzzle: the answer's row in `rows`, its line number and type.
   * Null for today's puzzle, whose answer never reaches the browser before a solving guess.
   */
  pin: { row: number; line: number; type: FindingType } | null;
};

/**
 * The landing hero: one real pull request under four SAMPLE reading paths (generated, never
 * players), Qodo's pass in its own lane, and the visitor's own pointer path on top.
 */
export function HeroBoard({ ticket, title, file, rows, pin }: HeroBoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const chipName = useRef<HTMLSpanElement>(null);
  const chipStat = useRef<HTMLSpanElement>(null);
  const target = pin?.row ?? null;

  useEffect(() => {
    if (!board.current || !field.current || !canvas.current || !hit.current) return;
    return startHeroBoard(
      {
        board: board.current,
        field: field.current,
        canvas: canvas.current,
        hit: hit.current,
        chip: chip.current,
        chipName: chipName.current,
        chipStat: chipStat.current,
      },
      rows,
      target,
    );
  }, [rows, target]);

  const label = pin ? `Practice PR #${ticket}` : `Today's PR #${ticket}`;
  return (
    <div className={cx("board")} ref={board} data-testid="hero-board">
      <div className={cx("bhead")}>
        <span>
          <b>{label}</b>{" "}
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
        {pin && (
          <div className={cx("chip")} ref={chip} aria-hidden="true">
            <span className={cx("t")}>
              {FINDING_LABELS[pin.type]}
              <span className={cx("ln")}> · line {pin.line}</span>
            </span>
            <span className={cx("s")} />
            <span className={cx("w")}>
              <span className={cx("wn")} ref={chipName} />
              <span ref={chipStat} />
            </span>
          </div>
        )}
      </div>
      <p className={cx("bfoot")}>
        Sample reading paths, generated for this preview and replayed 8&times; faster; move your pointer over the
        code to draw your own. {pin ? "Practice" : "Today's"} PR #{ticket}, {title}, {file}.
        {!pin && " The paths mark no line: finding it is the game."}
      </p>
      <p className="sr">
        {pin
          ? `Animation over the real diff of practice pull request ${ticket}. Four sample reading paths wander down the code, pause on lines, mark wrong guesses and converge on line ${pin.line}, which is taped as a ${FINDING_LABELS[pin.type].toLowerCase()}.`
          : `Animation over the real diff of today's pull request ${ticket}. Four sample reading paths wander down the code, pause on lines and gather below it, without marking any line.`}{" "}
        In a lane on the right, a violet line shows Qodo&apos;s pass: one straight read down the diff. Move your
        pointer over the code to draw your own path.
      </p>
    </div>
  );
}
