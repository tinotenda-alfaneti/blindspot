import {
  bishopAttacks,
  kingAttacks,
  knightAttacks,
  pawnAttacks,
  rookAttacks,
} from 'chessops/attacks';
import type { Board } from 'chessops/board';
import type { SquareSet } from 'chessops/squareSet';
import type { Role, Square } from 'chessops/types';
import { makeSquare, opposite } from 'chessops/util';
import type { Side } from './position.js';

export const PIECE_VALUE: Record<Role, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 0,
};

/** Material of `side` minus material of the opponent, in pawns. */
export function materialBalance(board: Board, side: Side): number {
  let total = 0;
  for (const sq of board.occupied) {
    const p = board.get(sq)!;
    total += (p.color === side ? 1 : -1) * PIECE_VALUE[p.role];
  }
  return total;
}

/** Pieces of `color` attacking `square`, given an occupancy (so x-rays appear as pieces are removed). */
export function attackersTo(
  board: Board,
  square: Square,
  color: Side,
  occupied: SquareSet,
): SquareSet {
  const diag = board.bishop.union(board.queen);
  const straight = board.rook.union(board.queen);
  return knightAttacks(square)
    .intersect(board.knight)
    .union(kingAttacks(square).intersect(board.king))
    .union(pawnAttacks(opposite(color), square).intersect(board.pawn))
    .union(bishopAttacks(square, occupied).intersect(diag))
    .union(rookAttacks(square, occupied).intersect(straight))
    .intersect(board[color])
    .intersect(occupied);
}

function leastValuable(board: Board, set: SquareSet): Square | undefined {
  let best: Square | undefined;
  let bestValue = Infinity;
  for (const sq of set) {
    const role = board.getRole(sq)!;
    const v = role === 'king' ? 100 : PIECE_VALUE[role];
    if (v < bestValue) {
      bestValue = v;
      best = sq;
    }
  }
  return best;
}

/**
 * Static exchange evaluation: material `attacker` can win by capturing on `square`
 * with the best sequence of captures and recaptures (each side may stop at any point).
 * Ignores pins and checks; callers confirm with engine lines.
 */
export function see(board: Board, square: Square, attacker: Side): number {
  const target = board.get(square);
  if (!target || target.color === attacker) return 0;
  const gain: number[] = [];
  let occupied = board.occupied;
  let side: Side = attacker;
  let onSquare = PIECE_VALUE[target.role];
  let from = leastValuable(board, attackersTo(board, square, side, occupied));
  if (from === undefined) return 0;
  let d = 0;
  gain[0] = onSquare;
  for (;;) {
    const role = board.getRole(from)!;
    onSquare = role === 'king' ? 100 : PIECE_VALUE[role];
    occupied = occupied.without(from);
    side = opposite(side);
    const next = leastValuable(board, attackersTo(board, square, side, occupied));
    if (next === undefined) break;
    // A king may only capture if the square is then safe.
    if (role === 'king') break;
    d++;
    gain[d] = onSquare - gain[d - 1]!;
    from = next;
  }
  while (d > 0) {
    gain[d - 1] = -Math.max(-gain[d - 1]!, gain[d]!);
    d--;
  }
  // The attacker may simply decline to capture.
  return Math.max(0, gain[0]);
}

export interface HangingPiece {
  square: string;
  role: Role;
  /** Material the opponent wins by capturing it (static exchange). */
  gain: number;
}

/** Pieces of `side` that the opponent could win material from by capturing. */
export function hangingPieces(board: Board, side: Side): HangingPiece[] {
  const out: HangingPiece[] = [];
  for (const sq of board[side]) {
    const role = board.getRole(sq)!;
    if (role === 'king') continue;
    const gain = see(board, sq, opposite(side));
    if (gain > 0) out.push({ square: makeSquare(sq), role, gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}
