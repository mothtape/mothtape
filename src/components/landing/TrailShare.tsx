import { FINDING_LABELS } from "@/core/labels";
import { classNames } from "../cx";
import { EXAMPLE_LINE, EXAMPLE_PR, EXAMPLE_ROW, EXAMPLE_ROWS, EXAMPLE_STAT, EXAMPLE_TRAIL } from "./exampleTrail";
import s from "./landing.module.css";
import { UNDER } from "./trails";

const cx = classNames(s);

const INK = "#18181a";
const PAPER = "#f4f3f0";
const QODO = "#7968fa";
const SANS = "Switzer, sans-serif";
const X0 = 46;
const CW = 4.6;
const TOP = 64;
const LH = 8.9;
const LANE_X = 528;
const QX = 552;
const X = (c: number) => Math.min(LANE_X - 10, X0 + c * CW);
const Y = (r: number) => TOP + r * LH;

/** The example share image, drawn from sample path 1 over practice PR #431. */
function ShareCard() {
  const tr = EXAMPLE_TRAIL;
  const points = tr.pts
    .filter((_, i) => i % 2 === 0 || i === tr.pts.length - 1)
    .map((p) => `${X(p.c).toFixed(1)},${Math.max(56, Y(p.r + UNDER)).toFixed(1)}`)
    .join(" ");
  const bottom = Y(EXAMPLE_ROWS.length);
  return (
    <svg
      viewBox="0 0 600 315"
      role="img"
      aria-label={`Example share image: a sample reading path over practice PR ${EXAMPLE_PR}, ${EXAMPLE_STAT.tries} tries in ${EXAMPLE_STAT.seconds} seconds, next to Qodo's single pass`}
    >
      <text x={28} y={36} fontFamily={SANS} fontSize={14} fontWeight={600} fill={INK} letterSpacing="-.3">
        Mothtape
      </text>
      <text x={98} y={36} fontFamily={SANS} fontSize={12} fill="#7f7d77">
        Practice PR #{EXAMPLE_PR}
      </text>
      <text x={572} y={36} textAnchor="end" fontFamily={SANS} fontSize={12} fill="#7f7d77">
        my reading path
      </text>
      <rect x={28} y={48} width={544} height={0.8} fill="rgba(24,24,26,.14)" />
      {/* the diff as quiet bars: one per line, length from the real text */}
      {EXAMPLE_ROWS.map((row, i) => {
        if (!row.text.trim() || row.kind === "hunk") return null;
        const ind = row.text.length - row.text.trimStart().length;
        const w = Math.min(LANE_X - 18 - (X0 + ind * CW), row.text.trim().length * CW);
        const fill = row.kind === "add" ? "rgba(24,24,26,.2)" : row.kind === "del" ? "rgba(24,24,26,.08)" : "rgba(24,24,26,.13)";
        return <rect key={i} x={X0 + ind * CW} y={Y(i + 0.5) - 1.1} width={w} height={2.2} rx={1} fill={fill} />;
      })}
      <rect x={28} y={Y(EXAMPLE_ROW)} width={544} height={LH} fill="rgba(24,24,26,.06)" />
      <rect x={28} y={Y(EXAMPLE_ROW) - 0.4} width={544} height={0.8} fill="rgba(24,24,26,.4)" />
      <rect x={28} y={Y(EXAMPLE_ROW + 1) - 0.4} width={544} height={0.8} fill="rgba(24,24,26,.4)" />
      <rect x={LANE_X} y={56} width={0.8} height={bottom - 56} fill="rgba(24,24,26,.14)" />
      <polyline points={points} fill="none" stroke="rgba(24,24,26,.82)" strokeWidth={1} strokeLinejoin="round" />
      {tr.dwells.map((d, i) => (
        <circle
          key={i}
          cx={X(d.c)}
          cy={Y(d.r + UNDER)}
          r={(1.6 + Math.min(5, ((d.t1 - d.t0) / 1000) * 1.2)).toFixed(1)}
          fill="none"
          stroke="rgba(24,24,26,.75)"
          strokeWidth={0.9}
        />
      ))}
      {tr.tries.map((q) => {
        const x = X(q.c);
        const y = Y(Math.floor(q.r) + 0.5);
        return (
          <g key={q.n}>
            {q.ok ? (
              <circle cx={x} cy={y} r={5} fill={INK} />
            ) : (
              <>
                <circle cx={x} cy={y} r={6} fill={PAPER} />
                <circle cx={x} cy={y} r={5} fill="none" stroke={INK} strokeWidth={0.9} />
                <line x1={x - 7} y1={y + 3.4} x2={x + 7} y2={y - 3.4} stroke={INK} strokeWidth={0.9} />
              </>
            )}
            <text x={x} y={y + 2.6} textAnchor="middle" fontFamily={SANS} fontSize={7} fontWeight={600} fill={q.ok ? PAPER : INK}>
              {q.n}
            </text>
          </g>
        );
      })}
      {/* Qodo's pass: one straight read, top to bottom */}
      <line x1={QX} y1={56} x2={QX} y2={bottom} stroke={QODO} strokeWidth={1.4} />
      <circle cx={QX} cy={bottom} r={2.4} fill={QODO} />
      <rect x={28} y={280} width={544} height={0.8} fill="rgba(24,24,26,.14)" />
      <text x={28} y={300} fontFamily={SANS} fontSize={12.5} fontWeight={600} fill={INK}>
        {FINDING_LABELS.requirement} · line {EXAMPLE_LINE}
      </text>
      <text x={196} y={300} fontFamily={SANS} fontSize={12.5} fill="#4f4e4a">
        {EXAMPLE_STAT.tries} tries · {EXAMPLE_STAT.seconds}s
      </text>
      <text x={572} y={300} textAnchor="end" fontFamily={SANS} fontSize={12.5} fontWeight={500} fill={QODO}>
        Qodo&apos;s pass
      </text>
    </svg>
  );
}

export function TrailShare() {
  return (
    <section className="s" id="trail" aria-labelledby="trail-h">
      <div className={cx("wrap", "share")}>
        <figure className={cx("card", "rv")}>
          <figcaption className={cx("tag")}>
            <span>Example share image</span>
            <span>drawn from sample path 1</span>
          </figcaption>
          <ShareCard />
        </figure>
        <div>
          <h2 id="trail-h" className="h2 rv">
            Your trail is your result
          </h2>
          <p className="lede rv d1">
            After you play, your own reading path becomes your share image: where you lingered, the lines you tried,
            the one you pinned, next to Qodo&apos;s single pass.
          </p>
          <ul className={cx("legend", "rv", "d2")}>
            <li>
              <b>Rings</b>
              <span>where you stopped to read. Bigger means longer.</span>
            </li>
            <li>
              <b>Numbered dots</b>
              <span>your tries. Wrong ones are struck through.</span>
            </li>
            <li>
              <b>The violet line</b>
              <span>Qodo, one pass, top to bottom.</span>
            </li>
            <li>
              <b>No identity</b>
              <span>The recorder keeps pointer positions per line, not who you are.</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
