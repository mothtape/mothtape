/*
 * SAMPLE reading paths for the landing hero. Nothing here comes from real players: the waypoints
 * are generated from the diff's own rows with a seeded random number generator, and the UI labels
 * them as sample paths. Tries are only placed when a caller passes a target row; the landing hero
 * never does (every puzzle it could show is still playable), so its paths read the code and gather
 * below it, pointing at no line at all.
 */
import type { DiffLine } from "@/core/diff";

export type RowKind = DiffLine["kind"];

/** One drawn row: `no` is the new-side line number, or the old-side one for a deleted line. */
export type HeroRow = { kind: RowKind; no: number | null; text: string };

/**
 * r = row (a row's centre is i + .5), c = character column, d = dwell ms, s = read-along sweep
 * (chars), k = "w" wrong try / "r" right try. Columns past ~80 are the margin next to Qodo's lane.
 */
export type Waypoint = { r: number; c: number; d?: number; s?: number; k?: "w" | "r" };
export type Reader = { name: string; seed: number; path: Waypoint[] };

export type TrailPoint = { t: number; c: number; r: number };
export type Dwell = { t0: number; t1: number; c: number; r: number; click: boolean };
export type Try = { t: number; c: number; r: number; ok: boolean; n: number };
export type Trail = {
  name: string;
  pts: TrailPoint[];
  dwells: Dwell[];
  tries: Try[];
  dur: number;
  /** Recording time at which the path enters the window, minus a short lead-in. */
  off: number;
  rightAt: number;
};

/** Rows the hero shows: a short window, like a reviewer's screen. */
export const WINDOW_ROWS = 12;
/** How far below the last row pinless paths gather, in rows: clear of every line. */
export const END_GAP = 0.8;
/** Where the answer sits in the window when there is one. */
const TARGET_OFFSET = 7;
/** Paths run a third of a row under the text they read, like an eye under a line. */
export const UNDER = 0.34;
/** Approximate px per column and per row, so arcs look the same in both directions. */
const NX = 7;
const NY = 21;

export function toHeroRows(lines: DiffLine[]): HeroRow[] {
  return lines.map((l) => ({ kind: l.kind, no: l.kind === "del" ? l.oldNo : l.newNo, text: l.text }));
}

/**
 * The first row of the window. With a target the window keeps it seven rows down; without one
 * it is the window with the most added lines, chosen from public data alone.
 */
export function heroWindow(rows: HeroRow[], target: number | null): number {
  const size = Math.min(WINDOW_ROWS, rows.length);
  const last = rows.length - size;
  if (target !== null) return Math.max(0, Math.min(last, target - TARGET_OFFSET));
  let best = 0;
  let bestCount = -1;
  for (let r0 = 0; r0 <= last; r0++) {
    const count = rows.slice(r0, r0 + size).filter((r) => r.kind === "add").length;
    if (count > bestCount) {
      best = r0;
      bestCount = count;
    }
  }
  return best;
}

export function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Evenly spaced picks from a list, in order. */
function spread<T>(list: T[], k: number): T[] {
  if (list.length <= k) return list;
  if (k === 1) return [list[Math.floor(list.length / 2)]!];
  return Array.from({ length: k }, (_, j) => list[Math.round((j * (list.length - 1)) / (k - 1))]!);
}

/**
 * Four sample readers over the window rows (indices relative to the window).
 * `target` is a row to converge on and tape, else null (the landing hero always passes null).
 */
export function sampleReaders(rows: HeroRow[], target: number | null): Reader[] {
  const n = rows.length;
  const indent = (i: number) => rows[i]!.text.length - rows[i]!.text.trimStart().length;
  const width = (i: number) => rows[i]!.text.trimEnd().length;
  const readable = (i: number) => rows[i]!.kind !== "hunk" && rows[i]!.text.trim() !== "";
  /** A column inside row i's text, `dc` characters past its indentation. */
  const col = (i: number, dc: number) => indent(i) + Math.max(0, Math.min(dc, width(i) - indent(i) - 2));
  const read = (i: number, d: number, s = 0): Waypoint => {
    const sweep = Math.min(s, Math.max(0, width(i) - indent(i) - 4));
    return { r: i + 0.5, c: col(i, 2), d, ...(sweep > 0 ? { s: sweep } : {}) };
  };

  const all = rows.map((_, i) => i).filter(readable);
  const above = all.filter((i) => target === null || i < target);
  const lower = all.filter((i) => i >= n / 2);

  if (target === null) {
    // No answer: read, look away, read on, and gather in the empty space well below the last row.
    const end = (c: number): Waypoint => ({ r: n + END_GAP, c });
    return [
      {
        name: "Sample 1",
        seed: 17,
        path: [
          { r: -1.2, c: 22 },
          ...spread(above, 5).map((i, j) => read(i, j === 3 ? 2600 : 400 + 220 * j, 30)),
          { r: n * 0.55, c: 80, d: 2400 },
          ...spread(lower, 2).map((i) => read(i, 700, 18)),
          end(30),
        ],
      },
      {
        name: "Sample 2",
        seed: 29,
        path: [
          { r: -1.4, c: 44 },
          ...spread(above, 4).map((i, j) => read(i, [900, 1200, 800, 1600][j]!, 32 + 4 * j)),
          { r: n * 0.4, c: 82, d: 4800 },
          ...spread(lower, 3).map((i) => read(i, 1100, 24)),
          end(26),
        ],
      },
      {
        name: "Sample 3",
        seed: 41,
        path: [{ r: -1.0, c: 10 }, ...spread(above, 3).map((i, j) => read(i, 320 + 80 * j)), end(33)],
      },
      {
        name: "Sample 4",
        seed: 53,
        path: [
          { r: -1.2, c: 60 },
          { r: n * 0.3, c: 46, d: 2200 },
          { r: n * 0.3, c: 84, d: 2400 },
          { r: n * 0.7, c: 30, d: 800 },
          end(36),
        ],
      },
    ];
  }

  const t = target;
  const pickable = all.filter((i) => i !== t && (rows[i]!.kind === "add" || rows[i]!.kind === "ctx"));
  const nearBelow = pickable.find((i) => i > t);
  const nearAbove = pickable.filter((i) => i < t).at(-1);
  const farAbove = pickable.find((i) => i < t);
  const farBelow = pickable.filter((i) => i > t).at(-1);
  const wrong = (i: number | undefined, dc: number, d: number): Waypoint[] =>
    i === undefined ? [] : [{ r: i + 0.5, c: col(i, dc), d, k: "w" }];
  const right = (dc: number, d: number): Waypoint => ({ r: t + 0.5, c: col(t, dc), d, k: "r" });
  const secondWrong = farBelow !== undefined && farBelow !== nearBelow ? farBelow : nearBelow;

  return [
    {
      name: "Sample 1",
      seed: 17,
      path: [
        { r: -1.2, c: 22 },
        ...spread(above, 5).map((i, j) => read(i, j === 3 ? 2600 : 400 + 220 * j, 30)),
        ...wrong(nearBelow ?? nearAbove, 20, 2800),
        { r: Math.max(0.6, t - 3.9), c: 80, d: 2400 },
        read(t, 500, 14),
        right(33, 2700),
      ],
    },
    {
      name: "Sample 2",
      seed: 29,
      path: [
        { r: -1.4, c: 44 },
        ...spread(above, 4).map((i, j) => read(i, [900, 1200, 800, 1600][j]!, 32 + 4 * j)),
        ...wrong(farAbove, 8, 2400),
        { r: Math.max(0.6, t - 2.3), c: 82, d: 4800 },
        ...wrong(farAbove === undefined ? nearBelow : secondWrong, 6, 2000),
        read(t, 900, 22),
        right(41, 4200),
      ],
    },
    {
      name: "Sample 3",
      seed: 41,
      path: [{ r: -1.0, c: 10 }, ...spread(above, 3).map((i, j) => read(i, 320 + 80 * j)), read(t, 700, 16), right(39, 2000)],
    },
    {
      name: "Sample 4",
      seed: 53,
      path: [
        { r: -1.2, c: 60 },
        { r: Math.max(0.5, t * 0.45), c: 46, d: 2200 },
        { r: Math.max(0.5, t * 0.75), c: 30, d: 800 },
        ...wrong(nearAbove ?? nearBelow, 20, 1700),
        { r: Math.max(0.6, t - 5.3), c: 84, d: 2400 },
        read(t, 1200, 10),
        right(43, 2600),
      ],
    },
  ];
}

const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

type Stop = Waypoint & { p?: number; half?: boolean };

/** Turns waypoints into an instrument-like recording: smooth arcs, flat carriage returns, still dwells. */
export function buildTrail(reader: Reader): Trail {
  const R = rng(reader.seed);
  const side = R() < 0.5 ? -1 : 1;
  const first = reader.path[0]!;
  const P: Stop[] = [first];
  for (let i = 1; i < reader.path.length; i++) {
    const a = P[P.length - 1]!;
    const b = reader.path[i]!;
    const dist = Math.hypot((b.c - a.c) * NX, (b.r - a.r) * NY);
    if (dist > 300) {
      // long jumps get a waypoint off the straight line, so they curve like a hand would
      const u = 0.45 + R() * 0.12;
      const off = side * (0.03 + R() * 0.04);
      P.push({
        c: a.c + (b.c - a.c) * u - (((b.r - a.r) * NY) / NX) * off,
        r: a.r + (b.r - a.r) * u + (((b.c - a.c) * NX) / NY) * off,
        p: 140 + R() * 200,
        half: true,
      });
      P.push({ ...b, half: true });
    } else P.push(b);
  }

  const pts: TrailPoint[] = [];
  const dwells: Dwell[] = [];
  const tries: Try[] = [];
  let t = 0;
  let c = first.c;
  let r = first.r;
  pts.push({ t, c, r });
  for (let i = 1; i < P.length; i++) {
    const s = P[i]!;
    const dc = s.c - c;
    const dr = s.r - r;
    const dist = Math.hypot(dc * NX, dr * NY);
    const dur = 260 + dist * (1.6 + R() * 0.9);
    const nl = Math.hypot(-dr * NY, dc * NX) || 1;
    const flat = dc < 0 && Math.abs(dr) <= 1.2 ? 0.2 : 1;
    const bend = side * Math.min(70, dist * (0.07 + R() * 0.08)) * (s.half ? 0.4 : 1) * flat;
    const ox = ((-dr * NY) / nl) * bend / NX;
    const oy = ((dc * NX) / nl) * bend / NY;
    const c1 = { c: c + dc * 0.3 + ox, r: r + dr * 0.3 + oy };
    const c2 = { c: c + dc * 0.75 + ox * 0.5, r: r + dr * 0.75 + oy * 0.5 };
    const steps = Math.max(2, Math.round(dur / 50));
    for (let j = 1; j <= steps; j++) {
      const u = ease(j / steps);
      const v = 1 - u;
      pts.push({
        t: t + j * 50,
        c: v * v * v * c + 3 * v * v * u * c1.c + 3 * v * u * u * c2.c + u * u * u * s.c,
        r: v * v * v * r + 3 * v * v * u * c1.r + 3 * v * u * u * c2.r + u * u * u * s.r,
      });
    }
    t += steps * 50;
    c = s.c;
    r = s.r;
    if (s.p) {
      t += s.p;
      pts.push({ t, c, r });
    }
    if (s.d) {
      dwells.push({ t0: t, t1: t + s.d, c, r, click: Boolean(s.k) });
      t += s.d;
      pts.push({ t, c, r });
    }
    if (s.k) {
      tries.push({ t, c, r, ok: s.k === "r", n: tries.length + 1 });
      t += 260;
    }
    if (s.s) {
      const cps = 10 + R() * 4;
      const sweepSteps = Math.max(2, Math.round(((s.s / cps) * 1000) / 50));
      for (let j = 1; j <= sweepSteps; j++) pts.push({ t: t + j * 50, c: c + s.s * (j / sweepSteps), r });
      t += sweepSteps * 50;
      c += s.s;
    }
  }
  pts.push({ t: t + 50, c, r });
  const enter = (pts.find((p) => p.r + UNDER >= -0.6) ?? { t: 0 }).t;
  return {
    name: reader.name,
    pts,
    dwells,
    tries,
    dur: t + 50,
    off: Math.max(0, enter - 1400),
    rightAt: (tries.find((x) => x.ok) ?? { t }).t,
  };
}
