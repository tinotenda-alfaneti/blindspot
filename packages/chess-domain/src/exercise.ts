import type { MistakeCategory, Severity } from './classify.js';
import { lineWin, sanLine } from './classify.js';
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
 * position would make a poor exercise (unreliable analysis, already decided, illegal).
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
