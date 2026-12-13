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

export const SLOW_ANSWER_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Next review, following the spec's initial heuristic (to be validated, not a scientific claim):
 * missed 1 day; acceptable-but-not-best 2 days; correct but slow 3 days;
 * correct 7 days, then doubling up to 30 days with repeated success.
 */
export function scheduleNext(
  card: CardState,
  grade: Grade,
  timeMs: number,
  now = new Date(),
): ScheduledCard {
  let intervalDays: number;
  let { reps, lapses } = card;
  if (grade === 'incorrect') {
    intervalDays = 1;
    reps = 0;
    lapses++;
  } else if (grade === 'acceptable') {
    intervalDays = 2;
    reps++;
  } else if (timeMs > SLOW_ANSWER_MS) {
    intervalDays = 3;
    reps++;
  } else {
    intervalDays =
      card.reps === 0 || card.intervalDays < 7 ? 7 : Math.min(30, card.intervalDays * 2);
    reps++;
  }
  return { intervalDays, reps, lapses, dueAt: new Date(now.getTime() + intervalDays * DAY_MS) };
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
