import type { MistakeCategory, Severity } from './classify.js';
import { lineMaterialSwing, lineWin, mateFor, sanLine } from './classify.js';
import type { EngineLine } from './engine.js';
import { positionFromFen, type Side } from './position.js';
import { parseUciMove } from './uci.js';

export interface ExerciseSource {
  fenBefore: string;
  category: MistakeCategory | string;
  severity: Severity;
  winBefore: number;
  /** The move actually played, to measure what it gave away. */
  playedUci?: string;
}

export interface ExerciseContext {
  /** Engine lines after the played move (White's point of view, best first). */
  afterLines?: EngineLine[];
  /** The player's rating in that game, which sets what counts as visible. */
  rating?: number | null;
}

export interface ExerciseDraft {
  fen: string;
  sideToMove: Side;
  prompt: string;
  goal: ExerciseGoal;
  /** Pawns won or saved compared with the move played (0 for mates). */
  material: number;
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
/**
 * What a player at a given rating can be expected to see. Every exercise needs a concrete
 * stake inside this horizon: mate, material won, or material (or mate) the played move
 * gave away. Positions where the engine's move is merely "better" stay in the game review.
 */
export interface ExerciseLevel {
  /** Smallest material difference (pawns, after recaptures) between best and played move. */
  minMaterial: number;
  /** How many of your own moves ahead the payoff (or the loss) must show up. */
  ownMoves: number;
  /** Longest mate (for you or against you) counted as visible. */
  maxMate: number;
}

const LEVELS: { below: number; level: ExerciseLevel }[] = [
  { below: 1200, level: { minMaterial: 3, ownMoves: 2, maxMate: 2 } },
  { below: 1600, level: { minMaterial: 2, ownMoves: 3, maxMate: 3 } },
  { below: 2000, level: { minMaterial: 2, ownMoves: 3, maxMate: 4 } },
  { below: Infinity, level: { minMaterial: 1, ownMoves: 4, maxMate: 5 } },
];

/** Thresholds for the player's rating in that game; an unknown rating counts as 1200–1599. */
export function exerciseLevel(rating: number | null | undefined): ExerciseLevel {
  const r = rating ?? 1400;
  return LEVELS.find((l) => r < l.below)!.level;
}

/** What the exercise asks for. */
export type ExerciseGoal = 'mate' | 'win_material' | 'stop_mate' | 'save_material';

interface Stake {
  goal: ExerciseGoal;
  /** Pawns gained (win) or saved (save) compared with the move played; 0 for mates. */
  material: number;
}

/**
 * The concrete reason this position is worth drilling, or null when the best move is only
 * better in an engine way (same material, no mate within the player's horizon).
 */
export function exerciseStake(
  fen: string,
  side: Side,
  best: EngineLine,
  played: { uci: string; after: EngineLine | undefined } | null,
  level: ExerciseLevel,
): Stake | null {
  const mateIn = mateFor(best, side);
  if (mateIn !== null && mateIn > 0 && mateIn <= level.maxMate)
    return { goal: 'mate', material: 0 };

  // Best line: the most it wins by one of your next moves (recapture counted).
  let bestGain = -Infinity;
  for (let plies = 1; plies <= 2 * level.ownMoves - 1; plies += 2)
    bestGain = Math.max(bestGain, lineMaterialSwing(fen, best.pv, side, plies));
  const window = 2 * level.ownMoves;
  const bestKeeps = lineMaterialSwing(fen, best.pv, side, window);

  // Played line: your move, then the engine's best play for both sides.
  let playedNet = 0;
  if (played?.after) {
    const theirMate = mateFor(played.after, side);
    if (
      theirMate !== null &&
      theirMate < 0 &&
      -theirMate <= level.maxMate &&
      !(mateIn && mateIn < 0)
    )
      return { goal: 'stop_mate', material: 0 };
    playedNet = lineMaterialSwing(fen, [played.uci, ...played.after.pv], side, window);
  }

  if (bestGain >= level.minMaterial && bestGain - playedNet >= level.minMaterial)
    return { goal: 'win_material', material: bestGain - playedNet };
  if (playedNet <= -level.minMaterial && bestKeeps - playedNet >= level.minMaterial)
    return { goal: 'save_material', material: bestKeeps - playedNet };
  return null;
}

const GOAL_PROMPTS: Record<ExerciseGoal, string> = {
  mate: 'There is a forced checkmate. Find it.',
  win_material: 'You can win material. Find the move.',
  stop_mate: 'Your king is in danger. Find the move that stops the mate.',
  save_material: 'Something of yours is about to be lost. Find the move that keeps your material.',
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
 * no single clear answer, or nothing concrete at stake within the player's horizon).
 */
export function buildExercise(
  m: ExerciseSource,
  beforeLines: EngineLine[],
  depth: number,
  ctx: ExerciseContext = {},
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

  // Something concrete must be at stake: mate, or material won or saved, soon enough to see.
  const level = exerciseLevel(ctx.rating);
  const played = m.playedUci ? { uci: m.playedUci, after: ctx.afterLines?.[0] } : null;
  const stake = exerciseStake(m.fenBefore, side, best, played, level);
  if (!stake) return null;

  // One clear answer: some engine alternative must be clearly worse. A mate is clear anyway.
  if (stake.goal !== 'mate') {
    const accepted = new Set(acceptableUci);
    const rejected = beforeLines.filter((l) => l.pv[0] && !accepted.has(l.pv[0]));
    if (rejected.length === 0) return null;
    const nextBest = Math.max(...rejected.map((l) => lineWin(l, side)));
    if (bestWin - nextBest < MIN_CLEAR_GAP) return null;
  }
  // Defending: the saving move is the answer; what follows is the engine's choice, not a puzzle.
  const defend = stake.goal === 'save_material' || stake.goal === 'stop_mate';
  const solutionLine = sanLine(m.fenBefore, best.pv, defend ? 1 : 6);
  return {
    fen: m.fenBefore,
    sideToMove: side,
    prompt: GOAL_PROMPTS[stake.goal],
    goal: stake.goal,
    material: stake.material,
    bestUci: best.pv[0],
    bestSan: solutionLine[0] ?? best.pv[0],
    acceptableUci: [...new Set(acceptableUci)],
    solutionLine,
    difficulty: DIFFICULTY[m.category] ?? 3,
  };
}
