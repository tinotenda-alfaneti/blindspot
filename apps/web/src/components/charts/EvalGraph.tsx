import { useState } from 'react';
import type { Severity } from '@blindspot/api-contracts';

export interface EvalPoint {
  ply: number;
  /** White's winning chances 0–100, or null if not evaluated. */
  win: number | null;
  /** Tooltip label, e.g. "12. Nf3 · +0.8". */
  label: string;
}

interface Props {
  points: EvalPoint[];
  mistakes: { ply: number; severity: Severity }[];
  currentPly: number;
  onSelect: (ply: number) => void;
}

const W = 600;
const H = 140;
const PAD = 6;

/** White's winning chances across the game; markers show the player's mistakes. */
export function EvalGraph({ points, mistakes, currentPly, onSelect }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const maxPly = Math.max(1, points.at(-1)?.ply ?? 1);
  const x = (ply: number) => PAD + (ply / maxPly) * (W - 2 * PAD);
  const y = (win: number) => PAD + (1 - win / 100) * (H - 2 * PAD);
  const byPly = new Map(points.map((p) => [p.ply, p]));

  const path = points
    .filter((p) => p.win !== null)
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.ply).toFixed(1)},${y(p.win!).toFixed(1)}`)
    .join('');
  const hovered = hover !== null ? byPly.get(hover) : undefined;
  const step = (W - 2 * PAD) / maxPly;

  return (
    <div className="chart-wrap">
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Evaluation graph: White's winning chances by move"
        onMouseLeave={() => setHover(null)}
      >
        <line className="gridline" x1={PAD} x2={W - PAD} y1={y(50)} y2={y(50)} />
        <text x={PAD + 2} y={y(100) + 10}>
          White better
        </text>
        <text x={PAD + 2} y={y(0) - 3}>
          Black better
        </text>
        <line className="current" x1={x(currentPly)} x2={x(currentPly)} y1={PAD} y2={H - PAD} />
        {hover !== null && (
          <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={PAD} y2={H - PAD} />
        )}
        <path className="series" pathLength={1} d={path} />
        {mistakes.map((m) => {
          const p = byPly.get(m.ply);
          if (!p || p.win === null) return null;
          return (
            <circle
              key={m.ply}
              className={`marker sev-${m.severity}`}
              cx={x(m.ply)}
              cy={y(p.win)}
              r={5}
            />
          );
        })}
        {/* Hit targets: one full-height column per ply, wider than the marks. */}
        {points.map((p) => (
          <rect
            key={p.ply}
            x={x(p.ply) - step / 2}
            y={0}
            width={Math.max(step, 4)}
            height={H}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHover(p.ply)}
            onClick={() => onSelect(p.ply)}
          />
        ))}
      </svg>
      {hovered && (
        <div className="tooltip" style={{ left: `${(x(hovered.ply) / W) * 100}%`, top: 0 }}>
          {hovered.label}
        </div>
      )}
      {mistakes.length > 0 && (
        <div className="legend" aria-label="Your mistakes">
          {(['inaccuracy', 'mistake', 'blunder'] as const).map((s) => (
            <span key={s}>
              <span
                className={`swatch sev-${s}`}
                style={{
                  background: `var(--status-${s === 'inaccuracy' ? 'warning' : s === 'mistake' ? 'serious' : 'critical'})`,
                }}
              />
              {s}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
