import { useEffect, useRef, useState } from 'react';

const reducedMotion = () =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A number that counts up from 0 to its value (instant when motion is reduced). */
export function CountUp({
  value,
  format,
  duration = 700,
}: {
  value: number;
  format: (v: number) => string;
  duration?: number;
}) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    // Frames may never come (background tab, headless): always land on the value.
    const done = setTimeout(() => {
      cancelAnimationFrame(raf);
      from.current = value;
      setShown(value);
    }, duration + 150);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [value, duration]);
  return <>{format(reducedMotion() ? value : shown)}</>;
}

/** Tiny trend line for a stat tile; draws itself in. Values listed in the accessible label. */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const pts = values
    .map((v, i) => (v === null ? null : ([i, v] as const)))
    .filter((p): p is readonly [number, number] => p !== null);
  if (pts.length < 2) return null;
  const W = 120;
  const H = 36;
  const max = Math.max(...pts.map((p) => p[1]), 0.1);
  const n = values.length - 1;
  const x = (i: number) => 2 + (i / n) * (W - 4);
  const y = (v: number) => 4 + (1 - v / max) * (H - 8);
  const d = pts
    .map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join('');
  const last = pts.at(-1)!;
  return (
    <svg
      className="spark"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${label}: ${pts.map((p) => p[1].toFixed(1)).join(', ')}`}
    >
      <path className="spark-line" d={d} pathLength={1} />
      <circle className="spark-dot" cx={x(last[0])} cy={y(last[1])} r={3.5} />
    </svg>
  );
}
