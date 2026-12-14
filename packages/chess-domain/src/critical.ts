import { lineWin } from './classify.js';
import type { EngineLine } from './engine.js';
import { positionFromFen, type Side } from './position.js';
import { parseUciMove } from './uci.js';

/**
 * Critical moments of a game for one player: the moves where it mattered most to stop
 * and think. Used to grade the player's own review before the engine is shown.
 */

export type CriticalReason = 'mistake' | 'only_move' | 'chance';

export interface CriticalMoment {
  /** Ply of the player's move at that moment. */
  ply: number;
  reasons: CriticalReason[];
}

export interface CriticalInput {
  /** Engine lines (White POV, best first) for the position after each ply; 0 is the start. */
  evals: Map<number, EngineLine[]>;
  player: Side;
  /** Ply of the last move. */
  plies: number;
  /** Side to move at ply 0. */
  firstMover: Side;
  /** Plies of the player's mistakes and blunders. */
  mistakes: number[];
}

const ONLY_MOVE_GAP = 25;
const CHANCE_DROP = 20;

export function criticalMoments(input: CriticalInput): CriticalMoment[] {
  const { evals, player } = input;
  const out = new Map<number, Set<CriticalReason>>();
  const add = (ply: number, r: CriticalReason) => {
    if (ply < 1 || ply > input.plies) return;
    (out.get(ply) ?? out.set(ply, new Set()).get(ply)!).add(r);
  };
  const moverAt = (ply: number): Side =>
    (ply % 2 === 1) === (input.firstMover === 'white') ? 'white' : 'black';
  const opponent: Side = player === 'white' ? 'black' : 'white';

  for (const p of input.mistakes) add(p, 'mistake');
  for (let ply = 1; ply <= input.plies; ply++) {
    const before = evals.get(ply - 1);
    if (!before?.[0]) continue;
    if (moverAt(ply) === player) {
      // Only one move keeps the position: the best line is far better than the second.
      const best = lineWin(before[0], player);
      const second = before[1] ? lineWin(before[1], player) : null;
      if (second !== null && best - second >= ONLY_MOVE_GAP && best >= 30) add(ply, 'only_move');
    } else {
      // The opponent's move threw something away: the player's next move is a chance.
      const after = evals.get(ply)?.[0];
      if (!after) continue;
      const drop = lineWin(before[0], opponent) - lineWin(after, opponent);
      if (drop >= CHANCE_DROP) add(ply + 1, 'chance');
    }
  }
  return [...out.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ply, r]) => ({ ply, reasons: [...r] }));
}

export interface MarkComparison {
  /** Critical moments the player marked (within one move either side). */
  found: CriticalMoment[];
  missed: CriticalMoment[];
  /** Marked plies that matched no critical moment. */
  extra: number[];
}

export function compareMarks(critical: CriticalMoment[], marked: number[]): MarkComparison {
  const near = (a: number, b: number) => Math.abs(a - b) <= 2;
  const found = critical.filter((c) => marked.some((m) => near(m, c.ply)));
  return {
    found,
    missed: critical.filter((c) => !found.includes(c)),
    extra: marked.filter((m) => !critical.some((c) => near(m, c.ply))),
  };
}

/** Clock data for one game: remaining time after each ply (null where unknown). */
export interface ClockedPly {
  ply: number;
  /** FEN after the move. */
  fen: string;
  moveUci: string | null;
  clockMs: number | null;
}

/** Base and increment in ms from a PGN TimeControl like "600+5". */
export function parseTimeControl(
  tc: string | null | undefined,
): { baseMs: number; incMs: number } | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc?.trim() ?? '');
  if (!m) return null;
  return { baseMs: Number(m[1]) * 1000, incMs: Number(m[2] ?? 0) * 1000 };
}

/** Time spent on each move (ply → ms), from the clock after each move. */
export function moveTimes(
  plies: ClockedPly[],
  timeControl: string | null | undefined,
): Map<number, number> {
  const tc = parseTimeControl(timeControl);
  const byPly = new Map(plies.map((p) => [p.ply, p]));
  const out = new Map<number, number>();
  if (!tc) return out;
  for (const p of plies) {
    if (p.ply < 1 || p.clockMs === null) continue;
    const prev = p.ply <= 2 ? tc.baseMs : byPly.get(p.ply - 2)?.clockMs;
    if (prev === null || prev === undefined) continue;
    out.set(p.ply, Math.max(0, prev - p.clockMs + tc.incMs));
  }
  return out;
}

/** An "easy" move: the only legal move, or recapturing on the square just captured on. */
export function isEasyMove(
  fenBefore: string,
  uci: string,
  prevUci: string | null,
  prevWasCapture: boolean,
): boolean {
  const pos = positionFromFen(fenBefore);
  let legal = 0;
  for (const [, dests] of pos.allDests()) legal += dests.size();
  if (legal === 1) return true;
  const move = parseUciMove(pos, uci);
  if (!move || !prevUci || !prevWasCapture) return false;
  return uci.slice(2, 4) === prevUci.slice(2, 4) && pos.board.occupied.has(move.to as number);
}

export interface TimeUse {
  /** Player moves with a known time. */
  moves: number;
  medianMs: number | null;
  avgCriticalMs: number | null;
  avgOtherMs: number | null;
  /** Critical moments played faster than half the median (and under 15 s). */
  rushedCritical: number[];
  /** Easy moves that took over 3× the median (and over 30 s). */
  slowEasy: number[];
  /** Plies of mistakes played in under 10 seconds. */
  fastMistakes: number[];
}

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

export function timeUse(
  plies: ClockedPly[],
  timeControl: string | null | undefined,
  player: Side,
  critical: number[],
  mistakes: number[],
): TimeUse {
  const times = moveTimes(plies, timeControl);
  const byPly = new Map(plies.map((p) => [p.ply, p]));
  const mine = [...times.entries()].filter(([ply]) => {
    const before = byPly.get(ply - 1);
    return before && (before.fen.split(' ')[1] === 'w') === (player === 'white');
  });
  const sorted = mine.map(([, t]) => t).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null;
  const crit = new Set(critical);
  const rushed: number[] = [];
  const slowEasy: number[] = [];
  const fast: number[] = [];
  for (const [ply, t] of mine) {
    if (median !== null && crit.has(ply) && t < median / 2 && t < 15_000) rushed.push(ply);
    if (mistakes.includes(ply) && t < 10_000) fast.push(ply);
    const p = byPly.get(ply);
    const before = byPly.get(ply - 1);
    const prev = before;
    const prevBefore = byPly.get(ply - 2);
    if (median !== null && p?.moveUci && before && t > Math.max(30_000, median * 3)) {
      const prevCapture =
        !!prev?.moveUci &&
        !!prevBefore &&
        positionFromFen(prevBefore.fen).board.occupied.has(squareIndex(prev.moveUci.slice(2, 4)));
      if (isEasyMove(before.fen, p.moveUci, prev?.moveUci ?? null, prevCapture)) slowEasy.push(ply);
    }
  }
  return {
    moves: mine.length,
    medianMs: median,
    avgCriticalMs: avg(mine.filter(([p]) => crit.has(p)).map(([, t]) => t)),
    avgOtherMs: avg(mine.filter(([p]) => !crit.has(p)).map(([, t]) => t)),
    rushedCritical: rushed,
    slowEasy,
    fastMistakes: fast,
  };
}

const squareIndex = (sq: string) => sq.charCodeAt(0) - 97 + 8 * (Number(sq[1]) - 1);
