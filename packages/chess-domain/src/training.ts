import { makeSanAndPlay, parseSan } from 'chessops/san';
import { fenOf, positionFromFen } from './position.js';
import { parseUciMove, toUci } from './uci.js';

export type Grade = 'best' | 'acceptable' | 'incorrect';

export interface GradableExercise {
  fen: string;
  bestUci: string;
  acceptableUci: string[];
}

export interface GradeResult {
  grade: Grade;
  /** Played move normalised to standard UCI, and in SAN. */
  moveUci: string;
  moveSan: string;
}

/** Grade a move against an exercise. Returns null if the move is illegal in the position. */
export function gradeAttempt(ex: GradableExercise, uci: string): GradeResult | null {
  const pos = positionFromFen(ex.fen);
  const move = parseUciMove(pos, uci);
  if (!move) return null;
  const moveUci = toUci(pos, move);
  const moveSan = makeSanAndPlay(pos.clone(), move);
  const grade: Grade =
    moveUci === ex.bestUci
      ? 'best'
      : ex.acceptableUci.includes(moveUci)
        ? 'acceptable'
        : 'incorrect';
  return { grade, moveUci, moveSan };
}

export interface CardState {
  intervalDays: number;
  reps: number;
  lapses: number;
}

export interface ScheduledCard extends CardState {
  dueAt: Date;
}

/** Start of the next day (UTC midnight, the same day boundary as the daily session). */
export const nextDayStart = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));

/**
 * Every exercise comes back the next day, whatever the result: daily repetition, as the
 * player chose over spacing reviews out by weeks. Reps and lapses are still counted.
 */
export function scheduleNext(card: CardState, grade: Grade, now = new Date()): ScheduledCard {
  const missed = grade === 'incorrect';
  return {
    intervalDays: 1,
    reps: missed ? 0 : card.reps + 1,
    lapses: missed ? card.lapses + 1 : card.lapses,
    dueAt: nextDayStart(now),
  };
}

/** Replay a SAN line from a FEN, returning each resulting position (for showing solutions). */
export function replaySan(
  fen: string,
  sans: string[],
): { san: string; uci: string; fen: string }[] {
  const pos = positionFromFen(fen);
  const out: { san: string; uci: string; fen: string }[] = [];
  for (const san of sans) {
    const move = parseSan(pos, san);
    if (!move) break;
    const uci = toUci(pos, move);
    pos.play(move);
    out.push({ san, uci, fen: fenOf(pos) });
  }
  return out;
}

/** FEN after playing a UCI move, or null if the FEN or move is invalid. */
export function fenAfterUci(fen: string, uci: string): string | null {
  try {
    const pos = positionFromFen(fen);
    const move = parseUciMove(pos, uci);
    if (!move) return null;
    pos.play(move);
    return fenOf(pos);
  } catch {
    return null;
  }
}
