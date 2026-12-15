import type { MistakeCategory, Severity } from './classify.js';
import { lineMaterialSwing, lineWin, sanLine } from './classify.js';
import type { EngineLine } from './engine.js';
import { positionFromFen, type Side } from './position.js';
import { parseUciMove } from './uci.js';

export interface ExerciseSource {
  fenBefore: string;
  category: MistakeCategory | string;
  severity: Severity;
  winBefore: number;
}

export interface ExerciseDraft {
  fen: string;
  sideToMove: Side;
  prompt: string;
  bestUci: string;
  bestSan: string;
  /** Every move accepted as correct: the best move plus near-equal engine alternatives. */
  acceptableUci: string[];
  solutionLine: string[];
  difficulty: 1 | 2 | 3;
}

/** Engine alternatives within this many win-% points of the best move are also correct. */
export const ACCEPTABLE_WIN_MARGIN = 5;
export const MIN_EXERCISE_DEPTH = 12;

/**
 * Clearly findable only. The best move must stand out: the best engine alternative that is
 * not accepted is at least this many win-% points worse (otherwise there is no one answer).
 */
export const MIN_CLEAR_GAP = 15;
/** "Find the win" exercises must pay off within this many plies (three of your moves)... */
export const PAYOFF_PLIES = 5;
/** ...by mate, or by winning at least this much material (pawns, after recaptures). */
export const MIN_PAYOFF = 2;
/** Longest mate counted as a visible payoff. */
export const MAX_VISIBLE_MATE = 3;

/** Categories where you had a win to find; the others are about not losing something. */
const FIND_THE_WIN = new Set([
  'missed_mate',
  'missed_capture',
  'missed_tactic',
  'missed_win',
  'endgame_technique',
]);

/** Mate for `side` within MAX_VISIBLE_MATE moves on this line. */
const quickMate = (l: EngineLine, side: Side) =>
  l.mate !== null &&
  l.mate !== 0 &&
  (side === 'white' ? l.mate : -l.mate) > 0 &&
  Math.abs(l.mate) <= MAX_VISIBLE_MATE;

/** Mate soon, or material won (net of recaptures) by one of your next three moves. */
function paysOff(fen: string, best: EngineLine, side: Side): boolean {
  if (quickMate(best, side)) return true;
  for (let plies = 1; plies <= PAYOFF_PLIES; plies += 2)
    if (lineMaterialSwing(fen, best.pv, side, plies) >= MIN_PAYOFF) return true;
  return false;
}

const PROMPTS: Record<string, string> = {
  missed_mate: 'There is a forced checkmate. Find the first move.',
  allowed_mate: 'Your king is in danger. Find a move that keeps it safe.',
  missed_threat: 'Your opponent is threatening something. Find the best move.',
  hanging_piece: 'Find the best move, and make sure your pieces stay safe.',
  missed_capture: 'You can win material. Find the move.',
  missed_tactic: 'There is a tactic that wins material. Find the first move.',
  missed_win: 'You are better here. Find the strongest continuation.',
  allowed_tactic: 'Careful: a natural move here walks into a tactic. Find the best move.',
  missed_trade: 'A trade is the best option here. Find it.',
  endgame_technique: 'Endgame: find the move that keeps the ending under control.',
  king_safety: 'Find a good move that keeps your king safe.',
  unclassified: 'Find the best move.',
};

const DIFFICULTY: Record<string, 1 | 2 | 3> = {
  missed_mate: 1,
  missed_capture: 1,
  hanging_piece: 1,
  allowed_mate: 2,
  missed_threat: 2,
  missed_tactic: 2,
  missed_win: 3,
  allowed_tactic: 2,
  missed_trade: 2,
  endgame_technique: 3,
  king_safety: 2,
  unclassified: 3,
};

/**
 * Turn a mistake into a "find the best move" exercise, or return null when the
 * position would make a poor exercise (unreliable analysis, already decided, illegal,
 * no single clear answer, or a win too deep to see).
 */
export function buildExercise(
  m: ExerciseSource,
  beforeLines: EngineLine[],
  depth: number,
): ExerciseDraft | null {
  const best = beforeLines[0];
  if (!best?.pv[0] || depth < MIN_EXERCISE_DEPTH) return null;
  if (m.severity === 'inaccuracy' && m.category !== 'missed_mate') return null;
  // Exercises drill concrete patterns; quiet positional mistakes stay in the game review.
  if (m.category === 'unclassified') return null;

  // Already lost: finding the "best" move teaches little. Already completely won: same,
  // unless there was a mate to find.
  if (m.winBefore < 10) return null;
  if (m.winBefore > 97 && m.category !== 'missed_mate') return null;

  const pos = positionFromFen(m.fenBefore);
  if (!parseUciMove(pos, best.pv[0])) return null;
  const side: Side = pos.turn;

  const bestWin = lineWin(best, side);
  const acceptableUci = beforeLines
    .filter((l) => l.pv[0] && bestWin - lineWin(l, side) < ACCEPTABLE_WIN_MARGIN)
    .map((l) => l.pv[0]!)
    .filter((uci) => parseUciMove(pos, uci));

  // One clear answer: some engine alternative must be clearly worse. A mate is clear anyway.
  if (!quickMate(best, side)) {
    const accepted = new Set(acceptableUci);
    const rejected = beforeLines.filter((l) => l.pv[0] && !accepted.has(l.pv[0]));
    if (rejected.length === 0) return null;
    const nextBest = Math.max(...rejected.map((l) => lineWin(l, side)));
    if (bestWin - nextBest < MIN_CLEAR_GAP) return null;
  }
  // A win you can see: the line must pay off soon, not in an engine-only way.
  if (FIND_THE_WIN.has(m.category) && !paysOff(m.fenBefore, best, side)) return null;

  const solutionLine = sanLine(m.fenBefore, best.pv, 6);
  return {
    fen: m.fenBefore,
    sideToMove: side,
    prompt: PROMPTS[m.category] ?? PROMPTS.unclassified!,
    bestUci: best.pv[0],
    bestSan: solutionLine[0] ?? best.pv[0],
    acceptableUci: [...new Set(acceptableUci)],
    solutionLine,
    difficulty: DIFFICULTY[m.category] ?? 3,
  };
}
