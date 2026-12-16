import { makeSanAndPlay } from 'chessops/san';
import { opposite, parseSquare } from 'chessops/util';
import { lineMaterialSwing, mateFor } from './classify.js';
import type { EngineLine } from './engine.js';
import { exerciseLevel, MIN_EXERCISE_DEPTH, type ExerciseSource } from './exercise.js';
import { legalMoves } from './feedback.js';
import { PIECE_VALUE, see } from './material.js';
import { positionFromFen, type Side } from './position.js';
import { cctvScan, passTurn } from './scan.js';
import { toUci } from './uci.js';

/**
 * "Find their threat" exercises (Heisman's first question of a safe move: what does the
 * opponent's last move threaten?). Built from a mistake where the player's move ignored a
 * threat already on the board and the opponent then carried it out. The board is shown
 * with the opponent to move: the player answers by playing the opponent's threat.
 */

export interface ThreatMove {
  uci: string;
  san: string;
  /** Points the move wins after recaptures; 0 for mate. */
  gain: number;
  mate: boolean;
}

export interface ThreatDraft {
  /** The position with the opponent to move (the player's turn passed). */
  fen: string;
  /** The opponent: the side the player moves for. */
  sideToMove: Side;
  prompt: string;
  bestUci: string;
  bestSan: string;
  /** Every threat that wins enough (or mates) counts. */
  acceptableUci: string[];
  solutionLine: string[];
  explanation: string;
  difficulty: 1 | 2 | 3;
}

export const THREAT_CATEGORY = 'their_threat';
export const THREAT_PROMPT = 'Before you move: what is your opponent threatening? Play their move.';

/**
 * The side to move's threats in `fen`: mates in one, and captures that net at least
 * `minGain` points after the best recapture (counted for that capture, not the cheapest).
 */
export function threatsIn(fen: string, minGain: number): ThreatMove[] {
  const pos = positionFromFen(fen);
  const side = pos.turn;
  const out: ThreatMove[] = [];
  for (const m of legalMoves(pos)) {
    if (!('from' in m)) continue;
    const next = pos.clone();
    const target = pos.board.get(m.to);
    const uci = toUci(pos, m);
    const san = makeSanAndPlay(pos.clone(), m);
    next.play(m);
    if (next.isCheckmate()) {
      out.push({ uci, san, gain: 0, mate: true });
      continue;
    }
    if (!target || target.color === side) continue;
    const gain = PIECE_VALUE[target.role] - see(next.board, m.to, opposite(side));
    if (gain >= minGain) out.push({ uci, san, gain, mate: false });
  }
  return out.sort((a, b) => Number(b.mate) - Number(a.mate) || b.gain - a.gain);
}

/**
 * A "find their threat" exercise from a mistake, or null. Needs: the threat was already on
 * the board before the player's move, it wins enough for the player's rating (or mates),
 * and the opponent's best reply to the move played is that threat.
 */
export function buildThreatExercise(
  m: ExerciseSource,
  depth: number,
  ctx: { afterLines?: EngineLine[]; rating?: number | null; playedSan?: string | null },
): ThreatDraft | null {
  if (depth < MIN_EXERCISE_DEPTH || m.severity === 'inaccuracy') return null;
  if (m.winBefore < 10) return null;
  const after = ctx.afterLines?.[0];
  const reply = after?.pv[0];
  if (!m.playedUci || !after || !reply) return null;
  const passed = passTurn(m.fenBefore);
  if (!passed) return null;

  const level = exerciseLevel(ctx.rating);
  const threats = threatsIn(passed, level.minMaterial);
  const carried = threats.find((t) => t.uci === reply);
  if (!carried) return null;

  // It had to cost something: material within the player's horizon, or a mate.
  const side: Side = positionFromFen(m.fenBefore).turn;
  const theirMate = mateFor(after, side);
  const mated = theirMate !== null && theirMate < 0 && -theirMate <= level.maxMate;
  const net = lineMaterialSwing(m.fenBefore, [m.playedUci, ...after.pv], side, 2 * level.ownMoves);
  if (!mated && net > -level.minMaterial) return null;

  const pos = positionFromFen(passed);
  const target = pos.board.get(parseSquare(carried.uci.slice(2, 4))!);
  const what = carried.mate
    ? `${carried.san} is checkmate.`
    : `${carried.san} wins your ${target?.role ?? 'piece'} on ${carried.uci.slice(2, 4)}, ` +
      `${carried.gain} point${carried.gain === 1 ? '' : 's'} after recaptures.`;
  const played = ctx.playedSan ?? m.playedUci;
  return {
    fen: passed,
    sideToMove: pos.turn,
    prompt: THREAT_PROMPT,
    bestUci: carried.uci,
    bestSan: carried.san,
    acceptableUci: threats.map((t) => t.uci),
    solutionLine: [carried.san],
    explanation: `${what} In the game you played ${played}, which did nothing about it, and they played it.`,
    difficulty: carried.mate ? 2 : 1,
  };
}

/** Level-1 hint for a threat exercise: the opponent's checks and captures, counted. */
export function threatScanLines(fen: string): { letter: string; text: string }[] {
  const s = cctvScan(fen);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return [
    { letter: 'Checks', text: s.checks ? `they have ${plural(s.checks, 'check')}` : 'none' },
    {
      letter: 'Captures',
      text: s.captures
        ? `they have ${plural(s.captures, 'capture')}, ${s.winningCaptures} winning material`
        : 'none',
    },
    { letter: 'Threats', text: 'which of your pieces is loose, or is your king short of squares?' },
  ];
}
