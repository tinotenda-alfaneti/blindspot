import { useState } from 'react';

const W = 1100;
const PAD = { l: 40, r: 12, t: 12, b: 22 };

const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export interface DatedPoint {
  t: number;
  value: number;
  label: string;
}

/** One rating series over time; the y axis fits the data (ratings never start at 0). */
export function RatingLine({
  points,
  from,
  to,
  ariaLabel,
}: {
  points: DatedPoint[];
  from: number;
  to: number;
  ariaLabel: string;
}) {
  const H = 260;
  const [hover, setHover] = useState<number | null>(null);
  const vs = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...vs) - 30) / 50) * 50;
  const hi = Math.ceil((Math.max(...vs) + 30) / 50) * 50;
  const x = (t: number) => PAD.l + ((t - from) / Math.max(1, to - from)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - PAD.t - PAD.b);
  const d = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join('');
  const h = hover !== null ? points[hover] : undefined;
  const ticks = [lo, Math.round((lo + hi) / 100) * 50, hi];
  return (
    <div className="chart-wrap">
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line className="gridline" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <path className="series" pathLength={1} d={d} />
        {points.map((p, i) => (
          <circle
            key={i}
            className="dot"
            cx={x(p.t)}
            cy={y(p.value)}
            r={hover === i ? 5 : points.length > 60 ? 2 : 3.5}
          />
        ))}
        {points.map((p, i) => (
          <rect
            key={`h${i}`}
            x={x(p.t) - 6}
            y={0}
            width={12}
            height={H}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
        <text x={PAD.l} y={H - 4}>
          {fmtDate(from)}
        </text>
        <text x={W - PAD.r} y={H - 4} textAnchor="end">
          {fmtDate(to)}
        </text>
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${(x(h.t) / W) * 100}%`, top: 0 }}>
          {h.label}
        </div>
      )}
    </div>
  );
}

export interface WeekBar {
  t: number;
  value: number;
  label: string;
}

/** Training volume per week, on the same time axis as the rating line. */
export function WeekBars({
  bars,
  from,
  to,
  ariaLabel,
}: {
  bars: WeekBar[];
  from: number;
  to: number;
  ariaLabel: string;
}) {
  const H = 140;
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const x = (t: number) => PAD.l + ((t - from) / Math.max(1, to - from)) * (W - PAD.l - PAD.r);
  // A bar starts at its week on the shared time axis: at most a week (less a 2px gap) and 24px
  // wide, clipped to the plot.
  const week = Math.min(24, x(from + 7 * 86_400_000) - x(from));
  const left = (t: number) => Math.max(PAD.l, x(t));
  const bw = (t: number) => Math.max(2, Math.min(x(t) + week - 2, W - PAD.r) - left(t));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const h = hover !== null ? bars[hover] : undefined;
  return (
    <div className="chart-wrap">
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHover(null)}
      >
        <line className="gridline" x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} />
        <text x={PAD.l - 6} y={y(max) + 4} textAnchor="end">
          {max}
        </text>
        <text x={PAD.l - 6} y={y(0) + 4} textAnchor="end">
          0
        </text>
        {bars.map((b, i) => {
          const top = y(b.value);
          return (
            <rect
              key={i}
              className="bar"
              x={left(b.t)}
              y={top}
              width={bw(b.t)}
              height={Math.max(0, y(0) - top)}
              rx={3}
              opacity={hover === null || hover === i ? 1 : 0.6}
              onMouseEnter={() => setHover(i)}
            />
          );
        })}
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${(x(h.t) / W) * 100}%`, top: 0 }}>
          {h.label}
        </div>
      )}
    </div>
  );
}
