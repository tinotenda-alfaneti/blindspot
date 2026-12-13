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
