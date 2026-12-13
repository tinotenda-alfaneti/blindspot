import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';

export type Side = 'white' | 'black';

/** Parse a FEN into a legal standard-chess position, or throw with a readable reason. */
export function positionFromFen(fen: string): Chess {
  const setup = parseFen(fen.trim());
  if (setup.isErr) throw new Error(`Invalid FEN: ${setup.error.message}`);
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error(`Illegal position: ${pos.error.message}`);
  return pos.value;
}

/** Full FEN. chessops only emits an en passant square when an ep capture is legal. */
export function fenOf(pos: Position): string {
  return makeFen(pos.toSetup());
}

/**
 * Chess identity of a position: board, side to move, castling rights and
 * (legal-only) en passant square. Move counters are excluded.
 */
export function positionKey(pos: Position): string {
  return makeFen(pos.toSetup(), { epd: true });
}

export function sideToMove(pos: Position): Side {
  return pos.turn;
}

/** 'checkmate' / 'stalemate' when the side to move has no legal moves, else null. */
export function terminalState(fen: string): 'checkmate' | 'stalemate' | null {
  const pos = positionFromFen(fen);
  if (pos.isCheckmate()) return 'checkmate';
  if (pos.isStalemate()) return 'stalemate';
  return null;
}
