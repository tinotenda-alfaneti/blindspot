import { useState } from 'react';

export interface TrendPoint {
  label: string;
  value: number | null;
}

const W = 240;
const H = 100;
const PAD = { l: 28, r: 10, t: 10, b: 18 };

/** One metric over time (single series: the card title names it, so no legend). */
export function TrendChart({
  points,
  format,
  ariaLabel,
}: {
  points: TrendPoint[];
  format: (v: number) => string;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  const max = Math.max(...values, 0.1) * 1.2;
  const n = Math.max(points.length - 1, 1);
  const x = (i: number) =>
    PAD.l + (points.length === 1 ? (W - PAD.l - PAD.r) / 2 : (i / n) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const d = points
    .map((p, i) => (p.value === null ? null : `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`))
    .filter(Boolean)
    .map((c, i) => `${i ? 'L' : 'M'}${c}`)
    .join('');
  const h = hover !== null ? points[hover] : undefined;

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
        <text x={PAD.l - 4} y={y(0) + 4} textAnchor="end">
          0
        </text>
        <text x={PAD.l - 4} y={y(max / 1.2) + 4} textAnchor="end">
          {format(max / 1.2)}
        </text>
        <path className="series" pathLength={1} d={d} />
        {points.map((p, i) =>
          p.value === null ? null : (
            <circle key={i} className="dot" cx={x(i)} cy={y(p.value)} r={hover === i ? 6 : 4.5} />
          ),
        )}
        {points.map((_, i) => (
          <rect
            key={i}
            x={x(i) - 15}
            y={0}
            width={30}
            height={H}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
        <text x={PAD.l} y={H - 3}>
          {points[0]?.label}
        </text>
        {points.length > 1 && (
          <text x={W - PAD.r} y={H - 3} textAnchor="end">
            {points.at(-1)?.label}
          </text>
        )}
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${(x(hover!) / W) * 100}%`, top: 0 }}>
          {h.label}: {h.value === null ? '—' : format(h.value)}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars as HTML: label, bar, value (value text in text colour, not the series colour). */
export function BarList({
  rows,
  format,
  max,
}: {
  rows: { label: string; value: number }[];
  format: (v: number) => string;
  max?: number;
}) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <table className="barlist">
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <td className="barcell">
              <span className="bar" style={{ width: `${Math.max(2, (r.value / top) * 100)}%` }} />
            </td>
            <td className="num">{format(r.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
