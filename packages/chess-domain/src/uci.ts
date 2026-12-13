import { castlingSide, normalizeMove, type Position } from 'chessops/chess';
import { kingCastlesTo, makeUci, parseUci } from 'chessops/util';
import type { Move } from 'chessops/types';

/**
 * Parse a standard UCI move (castling as e1g1) into a legal chessops move.
 * Returns undefined for malformed or illegal moves.
 */
export function parseUciMove(pos: Position, uci: string): Move | undefined {
  const raw = parseUci(uci.trim());
  if (!raw) return undefined;
  const move = normalizeMove(pos, raw);
  return pos.isLegal(move) ? move : undefined;
}

/** Standard UCI for a move in a position (chessops encodes castling as king-takes-rook). */
export function toUci(pos: Position, move: Move): string {
  const side = castlingSide(pos, move);
  if (side && 'from' in move) {
    return makeUci({ from: move.from, to: kingCastlesTo(pos.turn, side) });
  }
  return makeUci(move);
}
