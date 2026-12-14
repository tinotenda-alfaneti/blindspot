export type Phase = 'opening' | 'middlegame' | 'endgame';

/**
 * Rough game phase from a FEN: endgame when at most 6 pieces other than kings
 * and pawns remain; otherwise opening through move 12, then middlegame.
 */
export function gamePhase(fen: string): Phase {
  const [board = '', , , , , fullmove = '1'] = fen.split(' ');
  const pieces = (board.match(/[nbrqNBRQ]/g) ?? []).length;
  if (pieces <= 6) return 'endgame';
  return Number(fullmove) <= 12 ? 'opening' : 'middlegame';
}

/** Base time in ms from a PGN TimeControl like "600+5"; null for daily/unknown. */
export function baseTimeMs(timeControl: string | null | undefined): number | null {
  const m = timeControl?.match(/^(\d+)(?:\+\d+)?$/);
  return m ? Number(m[1]) * 1000 : null;
}

export const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'classical', 'daily'] as const;
export type TimeClass = (typeof TIME_CLASSES)[number];
/** Games counted in the metrics unless the user changes it: long enough to calculate, short enough to be real games. */
export const DEFAULT_TIME_CLASSES: TimeClass[] = ['rapid', 'classical'];

/**
 * Time class from a PGN TimeControl, using Lichess's rule: estimated duration
 * = base + 40 × increment seconds (<3 min bullet, <8 blitz, <25 rapid, else classical).
 * Correspondence ("-") and Chess.com daily ("1/86400") are daily. Null when unknown.
 */
export function timeClass(timeControl: string | null | undefined): TimeClass | null {
  if (!timeControl) return null;
  if (timeControl === '-' || /^\d+\/\d+$/.test(timeControl)) return 'daily';
  const m = timeControl.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return null;
  const estimate = Number(m[1]) + 40 * Number(m[2] ?? 0);
  if (estimate < 180) return 'bullet';
  if (estimate < 480) return 'blitz';
  if (estimate < 1500) return 'rapid';
  return 'classical';
}

/** Whether a game counts under the chosen time classes. Games with no time control always count. */
export function countsForTimeClasses(
  timeControl: string | null | undefined,
  classes: readonly string[],
): boolean {
  const c = timeClass(timeControl);
  return c === null || classes.includes(c);
}
