/*
 * The hero board's canvas: a diff window, four SAMPLE reading paths replayed 8x faster, Qodo's
 * single straight pass in its own lane, and the visitor's own pointer path. With a target row
 * the featured path's right try tapes that line and a chip opens under it; without one nothing
 * is taped and no line is singled out. The landing hero always passes none: it never pins a line
 * of a puzzle that can still be played. Every path comes from ./trails, never from players.
 */
import { buildTrail, END_GAP, sampleReaders, UNDER, type HeroRow, type Trail } from "./trails";

export type HeroElements = {
  board: HTMLElement;
  field: HTMLElement;
  canvas: HTMLCanvasElement;
  hit: HTMLElement;
  /** The verdict chip; only used with a target row. */
  chip: HTMLElement | null;
  chipName: HTMLElement | null;
  chipStat: HTMLElement | null;
};

/** Room the verdict chip opens under the taped line. */
const GAP = 50;
/** Replay speed, stated in the UI. */
const SPEED = 8;
/** The crowd's opacity, falling. */
const ALPHAS = [0.34, 0.25, 0.18];
/** ms of recording over which a path fades to its floor. */
const AGE = 26000;
/** How long Qodo's pass takes from the first row to the last. */
const QODO_MS = 2600;
const FEATURE_ORDER = [0, 1, 3, 2];
const INK = "24,24,26";
const QODO = "#7968fa";
const QRGB = "121,104,250";
const QODO_LABEL = "Qodo's pass";

type Layout = {
  mobile: boolean;
  n: number;
  lh: number;
  fs: number;
  cw: number;
  numR: number;
  mark: number;
  codeOff: number;
  top: number;
  laneW: number;
  laneX: number;
  qx: number;
  fx: number;
  knee: number;
  bandTop: number;
  bandBot: number;
};
type Placed = Trail & { px: [number, number][]; vr: number[]; dpx: [number, number][]; tpx: [number, number][] };
type Sched = {
  fi: number;
  crowd: { i: number; start: number; alpha: number }[];
  fStart: number;
  qStart: number;
  tape: number;
  hold: number;
  end: number;
};

export function startHeroBoard(el: HeroElements, rows: HeroRow[], target: number | null): () => void {
  const ctx = el.canvas.getContext("2d");
  const cache = document.createElement("canvas");
  const cctx = cache.getContext("2d");
  if (!ctx || !cctx) return () => {};

  const pinned = target !== null;
  const ANS = target ?? -1;
  const gapMax = pinned ? GAP : 0;
  const TR = sampleReaders(rows, target).map(buildTrail) as Placed[];

  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const css = getComputedStyle(document.documentElement);
  const GROUND = css.getPropertyValue("--ground").trim() || "#ecebe7";
  const MONO_FACE = css.getPropertyValue("--font-geist-mono").trim() || '"Geist Mono"';
  const MONO = `${MONO_FACE}, ui-monospace, SFMono-Regular, Menlo, monospace`;
  const SANS = '"Switzer", ui-sans-serif, system-ui, sans-serif';

  let W = 0;
  let H = 0;
  let DPR = 1;
  let L: Layout | null = null;
  let gap = 0;
  let gapTarget = 0;
  let disposed = false;

  function layout() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 700;
    const n = rows.length;
    let lh: number;
    if (mobile) lh = 19;
    else {
      // readable rows that grow a little with the screen, shrunk only if the verdict would fall below the fold
      lh = Math.max(19, Math.min(23, vh * 0.0235));
      if (pinned) {
        const fieldTop = el.field.getBoundingClientRect().top + window.scrollY;
        const room = (vh - fieldTop - GAP - 24) / (ANS + 1);
        if (room < lh) lh = Math.max(16, room);
      }
    }
    const fs = mobile ? 10.5 : Math.max(10, Math.min(13.5, lh * 0.6));
    ctx!.font = `400 ${fs}px ${MONO}`;
    const cw = ctx!.measureText("0").width;
    const numR = cw * 2.6;
    const mark = numR + cw * 1.2;
    const codeOff = mark + cw * 1.7;
    const laneW = mobile ? 40 : 76;
    if (!mobile) {
      const avail = (el.board.parentElement?.clientWidth ?? vw) - 80;
      const want = Math.round(codeOff + 81 * cw + 20 + laneW);
      const wpx = `${Math.min(want, avail)}px`;
      if (el.board.style.width !== wpx) el.board.style.width = wpx;
    } else if (el.board.style.width) el.board.style.width = "";
    W = Math.max(1, el.field.getBoundingClientRect().width);
    const top = 8;
    // a pin opens a verdict under its line; without one the paths gather in the room below the code
    H = Math.round(top + n * lh + (pinned ? GAP : (END_GAP + UNDER + 0.6) * lh) + 6);
    if (el.field.style.height !== `${H}px`) el.field.style.height = `${H}px`;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    el.canvas.width = Math.round(W * DPR);
    el.canvas.height = Math.round(H * DPR);
    const laneX = Math.round(W - laneW) + 0.5;
    const qx = Math.round(W - laneW / 2) + 0.5;
    const vis = (laneX - 18 - codeOff) / cw;
    const knee = Math.min(36, vis - 3);
    const fx = mobile ? Math.max(0.05, (vis - knee) / (86 - knee)) : 1;
    const bandTop = top + ANS * lh;
    L = { mobile, n, lh, fs, cw, numR, mark, codeOff, top, laneW, laneX, qx, fx, knee, bandTop, bandBot: bandTop + lh };
    for (const tr of TR) {
      tr.px = tr.pts.map((p) => xy(p.c, p.r + UNDER));
      tr.vr = tr.pts.map((p) => p.r + UNDER);
      tr.dpx = tr.dwells.map((d) => xy(d.c, d.r + UNDER));
      tr.tpx = tr.tries.map((d) => xy(d.c, Math.floor(d.r) + 0.5));
    }
    el.hit.style.width = `${laneX - 2}px`;
    if (el.chip) {
      el.chip.style.left = `${mobile ? 0 : Math.round(codeOff)}px`;
      el.chip.style.top = `${Math.round(L.bandBot + (GAP - (el.chip.offsetHeight || 32)) / 2)}px`;
    }
    renderCache();
  }

  function xy(c: number, r: number): [number, number] {
    const l = L!;
    let cc = c;
    if (l.mobile && cc > l.knee) cc = l.knee + (cc - l.knee) * l.fx;
    let x = l.codeOff + cc * l.cw;
    const k0 = l.laneX - 12 - 40;
    if (x > k0) x = k0 + 40 * (1 - Math.exp(-(x - k0) / 40));
    return [Math.max(3, x), l.top + r * l.lh];
  }
  const rowY = (i: number) => L!.top + (i + 0.5) * L!.lh;

  function rowText(cx: CanvasRenderingContext2D, i: number, mul: number) {
    const row = rows[i]!;
    const a = row.kind === "add" ? 0.62 : row.kind === "ctx" ? 0.46 : row.kind === "del" ? 0.3 : 0.34;
    cx.fillStyle = `rgba(${INK},${Math.min(1, a * mul)})`;
    cx.textAlign = "left";
    cx.fillText(row.text, L!.codeOff, rowY(i));
  }

  function renderCache() {
    const l = L!;
    const c = cctx!;
    cache.width = el.canvas.width;
    cache.height = el.canvas.height;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = `400 ${l.fs}px ${MONO}`;
    c.textBaseline = "middle";
    c.save();
    c.beginPath();
    c.rect(0, 0, l.laneX - 14, H);
    c.clip();
    rows.forEach((row, i) => {
      const y = rowY(i);
      if (row.kind === "hunk") {
        c.textAlign = "left";
        c.fillStyle = `rgba(${INK},.34)`;
        c.fillText(row.text, l.codeOff, y);
        return;
      }
      c.textAlign = "right";
      c.fillStyle = `rgba(${INK},.32)`;
      c.fillText(String(row.no ?? ""), l.numR, y);
      if (row.kind === "add" || row.kind === "del") {
        c.textAlign = "left";
        c.fillStyle = `rgba(${INK},.4)`;
        c.fillText(row.kind === "add" ? "+" : "-", l.mark, y);
      }
      rowText(c, i, 1);
    });
    c.restore();
    // the last rows run out into the ground: the file continues
    c.globalCompositeOperation = "destination-out";
    const yb = l.top + l.n * l.lh;
    const g = c.createLinearGradient(0, yb - l.lh * 2, 0, yb);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,.85)");
    c.fillStyle = g;
    c.fillRect(0, yb - l.lh * 2, W, l.lh * 2 + 2);
    // and the window starts mid-file: the first row eases in from above
    const gt = c.createLinearGradient(0, l.top, 0, l.top + l.lh * 1.4);
    gt.addColorStop(0, "rgba(0,0,0,.6)");
    gt.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gt;
    c.fillRect(0, 0, W, l.top + l.lh * 1.4);
    if (l.mobile) {
      const gr = c.createLinearGradient(l.laneX - 40, 0, l.laneX - 8, 0);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(1, "rgba(0,0,0,1)");
      c.fillStyle = gr;
      c.fillRect(l.laneX - 40, 0, 40, H);
    }
    c.globalCompositeOperation = "source-over";
  }

  // the diff is drawn in two pieces so the verdict can open between them
  function drawCode() {
    const l = L!;
    const s = pinned ? Math.round(l.bandBot * DPR) : cache.height;
    ctx!.drawImage(cache, 0, 0, cache.width, s, 0, 0, W, s / DPR);
    if (cache.height - s > 0) {
      ctx!.drawImage(cache, 0, s, cache.width, cache.height - s, 0, s / DPR + gap, W, (cache.height - s) / DPR);
    }
    ctx!.fillStyle = `rgba(${INK},.12)`;
    ctx!.fillRect(l.laneX - 0.5, 0, 1, H);
  }
  const shiftY = (vr: number) => (pinned && vr >= ANS + 1 ? gap : 0);

  /* ---------- drawing ---------- */
  function clipCode() {
    ctx!.save();
    ctx!.beginPath();
    ctx!.rect(0, L!.top - 6, L!.laneX - 3, H);
    ctx!.clip();
  }
  const ageMul = (t: number, rt: number) => 0.5 + 0.5 * Math.max(0, Math.min(1, 1 - (rt - t) / AGE));

  function drawTrail(tr: Placed, rt: number, alpha: number, featured: boolean) {
    const c = ctx!;
    const P = tr.pts;
    const X = tr.px;
    const V = tr.vr;
    const rEnd = Math.min(rt, tr.dur);
    c.lineWidth = 1;
    c.lineJoin = "round";
    c.lineCap = "butt";
    let i = 1;
    let px = X[0]![0];
    let py = X[0]![1] + shiftY(V[0]!);
    while (i < P.length && P[i]!.t <= rt) {
      // stroke in short chunks so older stretches fade
      c.strokeStyle = `rgba(${INK},${alpha * ageMul(P[i]!.t, rEnd)})`;
      c.beginPath();
      c.moveTo(px, py);
      const stop = Math.min(P.length, i + 10);
      for (; i < stop && P[i]!.t <= rt; i++) {
        px = X[i]![0];
        py = X[i]![1] + shiftY(V[i]!);
        c.lineTo(px, py);
      }
      c.stroke();
    }
    let head: [number, number] = [px, py];
    if (i < P.length && rt > P[i - 1]!.t) {
      const u = (rt - P[i - 1]!.t) / (P[i]!.t - P[i - 1]!.t);
      const nx = X[i]![0];
      const ny = X[i]![1] + shiftY(V[i]!);
      head = [px + (nx - px) * u, py + (ny - py) * u];
      c.strokeStyle = `rgba(${INK},${alpha})`;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(head[0], head[1]);
      c.stroke();
    }
    // dwell rings: small and exact, radius grows with the dwell
    for (let j = 0; j < tr.dwells.length; j++) {
      const d = tr.dwells[j]!;
      if (rt < d.t0) break;
      const el2 = Math.min(rt, d.t1) - d.t0;
      const rad = 2 + Math.min(7, (el2 / 1000) * 1.7);
      const [x, y0] = tr.dpx[j]!;
      const y = y0 + shiftY(d.r + UNDER);
      c.strokeStyle = `rgba(${INK},${alpha * 0.85 * ageMul(d.t1, rEnd)})`;
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.stroke();
      if (featured && !d.click && rt >= d.t1 && d.t1 - d.t0 >= 2400 && !L!.mobile) {
        c.font = `500 10.5px ${SANS}`;
        c.textBaseline = "alphabetic";
        c.fillStyle = `rgba(${INK},${alpha * 0.6})`;
        const lbl = `${((d.t1 - d.t0) / 1000).toFixed(1)}s`;
        const ri = Math.floor(d.r + UNDER - 0.55);
        const txt = rows[ri] ? rows[ri]!.text.length : 0;
        const lx = x + rad + 4;
        if (lx > L!.codeOff + txt * L!.cw + 6 && lx + 30 < L!.laneX - 6) {
          c.textAlign = "left";
          c.fillText(lbl, lx, y - rad + 2);
        }
      }
    }
    if (rt < tr.dur && rt > 0) {
      c.fillStyle = `rgba(${INK},${Math.min(1, alpha + 0.1)})`;
      c.beginPath();
      c.arc(head[0], head[1], featured ? 2.2 : 1.6, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawTries(tr: Placed, rt: number, alpha: number, featured: boolean, settled: boolean) {
    for (let j = 0; j < tr.tries.length; j++) {
      const q = tr.tries[j]!;
      if (rt < q.t) break;
      const [x, y0] = tr.tpx[j]!;
      const struck = settled || (rt - q.t) / SPEED > 220;
      drawTry(x, y0 + shiftY(Math.floor(q.r) + 0.5), q.n, q.ok, struck, alpha, featured);
    }
  }

  function drawTry(x: number, y: number, n: number, ok: boolean, struck: boolean, alpha: number, big: boolean) {
    const c = ctx!;
    const rad = big ? 6.5 : 5.5;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineWidth = 1;
    c.font = `600 ${big ? 9 : 8}px ${SANS}`;
    if (!ok && struck) {
      c.fillStyle = GROUND;
      c.beginPath();
      c.arc(x, y, rad + 1.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = `rgba(${INK},${Math.min(1, alpha)})`;
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = `rgba(${INK},${Math.min(1, alpha)})`;
      c.fillText(String(n), x, y + 0.5);
      c.beginPath();
      c.moveTo(x - rad - 3, y + rad * 0.65);
      c.lineTo(x + rad + 3, y - rad * 0.65);
      c.stroke();
    } else {
      c.fillStyle = `rgba(${INK},${Math.min(1, alpha)})`;
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = GROUND;
      c.fillText(String(n), x, y + 0.5);
    }
  }

  function drawTape(p: number, alpha: number) {
    if (!pinned || p <= 0) return;
    const c = ctx!;
    const l = L!;
    const y = l.bandTop;
    const h = l.lh;
    const xe = W * Math.min(1, p);
    c.fillStyle = `rgba(${INK},${0.065 * alpha})`;
    c.fillRect(0, y, xe, h);
    c.fillStyle = `rgba(${INK},${0.4 * alpha})`;
    c.fillRect(0, Math.round(y) - 0.5, xe, 1);
    c.fillRect(0, Math.round(y + h) - 0.5, xe, 1);
    c.save();
    c.beginPath();
    c.rect(0, y, Math.min(xe, l.laneX - 14), h);
    c.clip();
    c.font = `400 ${l.fs}px ${MONO}`;
    c.textBaseline = "middle";
    rowText(c, ANS, 1 + 0.7 * alpha);
    c.restore();
  }

  // Qodo: one straight pass down its own lane, an even tick per line it reads. It stops on nothing.
  function drawQodo(qt: number, alpha: number) {
    if (qt <= 0) return;
    const c = ctx!;
    const l = L!;
    const y0 = l.top - 2;
    const yEnd = l.top + l.n * l.lh - 2;
    const y = Math.min(yEnd, y0 + (qt * (yEnd - y0)) / QODO_MS);
    const yy = y + (pinned && y > l.bandBot ? gap : 0);
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = `rgba(${QRGB},.42)`;
    rows.forEach((row, i) => {
      if (!row.text.trim() || row.kind === "hunk" || rowY(i) > y) return;
      c.fillRect(l.qx - 4, Math.round(rowY(i) + shiftY(i + 0.5)) - 0.5, 8, 1);
    });
    c.shadowColor = `rgba(${QRGB},.55)`;
    c.shadowBlur = 6;
    c.strokeStyle = QODO;
    c.lineWidth = 1.5;
    c.lineCap = "butt";
    c.beginPath();
    c.moveTo(l.qx, y0);
    c.lineTo(l.qx, yy);
    c.stroke();
    c.fillStyle = QODO;
    c.beginPath();
    c.arc(l.qx, yy, 2.4, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    if (!l.mobile) {
      // the label rides above the head
      c.font = `500 10.5px ${SANS}`;
      const tw = Math.ceil(c.measureText(QODO_LABEL).width) + 14;
      const th = 17;
      const tx = Math.min(l.qx, W - 1 - tw / 2);
      const ty = Math.max(th / 2 + 1, yy - 14);
      c.fillStyle = GROUND;
      c.strokeStyle = `rgba(${QRGB},.75)`;
      c.lineWidth = 1;
      roundRect(tx - tw / 2, ty - th / 2, tw, th, th / 2);
      c.fill();
      c.stroke();
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = QODO;
      c.fillText(QODO_LABEL, tx, ty + 0.5);
    }
    c.restore();
  }

  function roundRect(x: number, y: number, w: number, h: number, r: number) {
    const c = ctx!;
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    c.lineTo(x + r, y + h);
    c.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
    c.closePath();
  }

  function headRow(tr: Trail, rt: number) {
    const P = tr.pts;
    let k = 0;
    while (k < P.length - 1 && P[k + 1]!.t <= rt) k++;
    return Math.floor(P[k]!.r + UNDER);
  }

  function lift(i: number, a: number) {
    if (i < 0 || i >= rows.length || rows[i]!.kind === "hunk" || a <= 0 || i === ANS) return;
    const c = ctx!;
    c.font = `400 ${L!.fs}px ${MONO}`;
    c.textBaseline = "middle";
    c.save();
    c.translate(0, shiftY(i + 0.5));
    c.beginPath();
    c.rect(0, 0, L!.laneX - 14, H);
    c.clip();
    rowText(c, i, 1 + 0.45 * a);
    c.restore();
  }

  /* ---------- replay ---------- */
  let loopIdx = 0;
  let loopT0 = 0;
  let sched: Sched | null = null;
  let chipShown = false;
  let frozenT: number | null = null;
  let replayFade = 1;

  function makeSched(): Sched {
    const fi = FEATURE_ORDER[loopIdx % FEATURE_ORDER.length]!;
    const crowd = [0, 1, 2, 3]
      .filter((i) => i !== fi)
      .map((i, k) => ({ i, start: 150 + k * 650, alpha: ALPHAS[k]! }));
    const fStart = 1500;
    const featured = TR[fi]!;
    const crowdEnd = Math.max(...crowd.map((c) => c.start + (TR[c.i]!.dur - TR[c.i]!.off) / SPEED));
    const tape = pinned ? fStart + (featured.rightAt - featured.off) / SPEED : Infinity;
    const featuredEnd = fStart + (featured.dur - featured.off) / SPEED;
    const hold = pinned ? Math.max(tape + 5200, crowdEnd + 1200) : Math.max(featuredEnd + 2600, crowdEnd + 1200);
    if (el.chipName && el.chipStat) {
      const tries = featured.tries.length;
      el.chipName.textContent = `${featured.name} · `;
      el.chipStat.textContent = `${tries} ${tries === 1 ? "try" : "tries"} · ${Math.round(featured.rightAt / 1000)}s`;
    }
    return { fi, crowd, fStart, qStart: 700, tape, hold, end: hold + 900 };
  }

  function showChip(on: boolean) {
    if (!el.chip) return;
    el.chip.toggleAttribute("data-on", on);
    gapTarget = on ? gapMax : 0;
  }

  function startLoop(now: number) {
    loopT0 = now;
    sched = makeSched();
    chipShown = false;
    showChip(false);
  }

  function drawReplay(T: number, fade: number) {
    const s = sched!;
    const fin = T === Infinity;
    const featured = TR[s.fi]!;
    const fr = fin ? Infinity : (T - s.fStart) * SPEED + featured.off;
    if (frozenT === null) drawTape(fin ? 1 : (T - s.tape) / 280, fade);
    clipCode();
    if (T > s.fStart && fr < featured.dur) lift(headRow(featured, fr), fade);
    for (const c of s.crowd) {
      const rt = fin ? Infinity : (T - c.start) * SPEED + TR[c.i]!.off;
      if (T > c.start) drawTrail(TR[c.i]!, rt, c.alpha * fade, false);
    }
    if (T > s.fStart) drawTrail(featured, fr, 0.9 * fade, true);
    for (const c of s.crowd) {
      const rt = fin ? Infinity : (T - c.start) * SPEED + TR[c.i]!.off;
      if (T > c.start) drawTries(TR[c.i]!, rt, c.alpha * 1.6 * fade, false, fin);
    }
    if (T > s.fStart) drawTries(featured, fr, 0.9 * fade, true, fin);
    ctx!.restore();
    drawQodo(fin ? Infinity : T - s.qStart, fade);
    if (pinned && frozenT === null && !chipShown && (fin || T >= s.tape + 260)) {
      chipShown = true;
      showChip(true);
    }
  }

  /* ---------- the visitor's own path ---------- */
  const U = {
    on: false,
    pts: [] as [number, number][],
    dwells: [] as { x: number; y: number; t0: number; t1: number }[],
    last: 0,
    lx: 0,
    ly: 0,
    dwell: null as { x: number; y: number; t0: number } | null,
    fadeT0: 0,
  };
  let leaveTimer = 0;

  function userStart(now: number) {
    Object.assign(U, { on: true, pts: [], dwells: [], last: now, dwell: null, fadeT0: 0 });
    frozenT = now - loopT0;
    showChip(false);
  }
  function local(e: PointerEvent): [number, number] {
    const b = el.field.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function scheduleLeave(ms: number) {
    window.clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => {
      U.fadeT0 = performance.now();
      kick();
    }, ms);
  }
  function onMove(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    const now = performance.now();
    if (!U.on || U.fadeT0) userStart(now);
    window.clearTimeout(leaveTimer);
    const [x, y] = local(e);
    if (U.dwell) {
      if (now - U.dwell.t0 > 380) U.dwells.push({ ...U.dwell, t1: now });
      U.dwell = null;
    }
    U.pts.push([x, y]);
    U.last = now;
    U.lx = x;
    U.ly = y;
    if (U.pts.length > 4000) U.pts.splice(0, 1000);
    kick();
  }
  function onDown(e: PointerEvent) {
    if (e.pointerType !== "touch") return;
    const now = performance.now();
    if (!U.on || U.fadeT0) userStart(now);
    const [x, y] = local(e);
    U.pts.push([x, y]);
    U.lx = x;
    U.ly = y;
    U.last = now;
    kick();
    scheduleLeave(4200);
  }
  function onLeave(e: PointerEvent) {
    if (U.on && e.pointerType !== "touch") scheduleLeave(2400);
  }

  function drawUser(now: number) {
    let a = 1;
    if (U.fadeT0) {
      a = 1 - (now - U.fadeT0) / 700;
      if (a <= 0) {
        U.on = false;
        U.fadeT0 = 0;
        frozenT = null;
        startLoop(now);
        return;
      }
    }
    const c = ctx!;
    clipCode();
    const P = U.pts;
    if (P.length > 1) {
      c.strokeStyle = `rgba(${INK},${0.9 * a})`;
      c.lineWidth = 1;
      c.lineJoin = "round";
      c.lineCap = "butt";
      c.beginPath();
      c.moveTo(P[0]![0], P[0]![1]);
      for (let i = 1; i < P.length; i++) c.lineTo(P[i]![0], P[i]![1]);
      c.stroke();
    }
    c.lineWidth = 1;
    c.strokeStyle = `rgba(${INK},${0.85 * a})`;
    for (const d of U.dwells) {
      const rad = 2 + Math.min(7, ((d.t1 - d.t0) / 1000) * 1.7);
      c.beginPath();
      c.arc(d.x, d.y, rad, 0, Math.PI * 2);
      c.stroke();
    }
    if (!U.fadeT0 && P.length && now - U.last > 380) {
      if (!U.dwell) U.dwell = { x: U.lx, y: U.ly, t0: U.last };
      const rad = 2 + Math.min(7, ((now - U.dwell.t0) / 1000) * 1.7);
      c.beginPath();
      c.arc(U.dwell.x, U.dwell.y, rad, 0, Math.PI * 2);
      c.stroke();
    }
    if (P.length) {
      c.fillStyle = `rgba(${INK},${a})`;
      c.beginPath();
      c.arc(U.lx, U.ly, 2.2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  /* ---------- frame loop ---------- */
  let visible = true;
  let raf = 0;
  let lastNow = 0;

  function frame(now: number) {
    raf = 0;
    if (!L || !sched) return;
    const dt = lastNow ? Math.min(64, now - lastNow) : 16;
    lastNow = now;
    if (RM.matches) gap = gapTarget;
    else gap += (gapTarget - gap) * Math.min(1, dt / 110);
    if (Math.abs(gapTarget - gap) < 0.3) gap = gapTarget;
    ctx!.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx!.clearRect(0, 0, W, H);
    drawCode();
    if (RM.matches && !U.on) {
      drawReplay(Infinity, 1);
    } else {
      let T = frozenT ?? now - loopT0;
      if (frozenT === null && T >= sched.end) {
        loopIdx++;
        startLoop(now);
        T = 0;
      }
      if (frozenT === null && T >= sched.hold && chipShown) showChip(false);
      replayFade =
        frozenT !== null
          ? Math.max(0.1, replayFade - 0.06)
          : T >= sched.hold
            ? Math.max(0, 1 - (T - sched.hold) / 900)
            : Math.min(1, replayFade + 0.08);
      drawReplay(T, replayFade);
      if (U.on) drawUser(now);
    }
    if (!raf && visible && (!RM.matches || U.on || gap !== gapTarget)) raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }

  let resizeRaf = 0;
  const onResize = () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      layout();
      kick();
    });
  };
  const relayout = () => {
    if (L && !disposed) {
      layout();
      kick();
    }
  };
  const observer = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    if (visible) kick();
  });

  let inited = false;
  function init() {
    if (inited || disposed) return;
    inited = true;
    layout();
    startLoop(performance.now());
    kick();
    window.addEventListener("resize", onResize);
    observer.observe(el.field);
    RM.addEventListener("change", kick);
    el.hit.addEventListener("pointermove", onMove);
    el.hit.addEventListener("pointerdown", onDown);
    el.hit.addEventListener("pointerleave", onLeave);
    document.fonts.addEventListener("loadingdone", relayout);
  }

  const fontsReady = Promise.all([document.fonts.load(`400 12px ${MONO_FACE}`), document.fonts.load('600 12px "Switzer"')]);
  const fontTimeout = new Promise<void>((resolve) => window.setTimeout(resolve, 2500));
  Promise.race([fontsReady, fontTimeout]).then(init, init);
  document.fonts.ready.then(relayout);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    cancelAnimationFrame(resizeRaf);
    window.clearTimeout(leaveTimer);
    window.removeEventListener("resize", onResize);
    observer.disconnect();
    RM.removeEventListener("change", kick);
    el.hit.removeEventListener("pointermove", onMove);
    el.hit.removeEventListener("pointerdown", onDown);
    el.hit.removeEventListener("pointerleave", onLeave);
    document.fonts.removeEventListener("loadingdone", relayout);
  };
}
