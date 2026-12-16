import type { Chess } from 'chessops/chess';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import type { Move, Role } from 'chessops/types';
import { makeSquare, opposite, parseSquare, squareRank } from 'chessops/util';
import { attackersTo, hangingPieces, PIECE_VALUE, see } from './material.js';
import { positionFromFen, type Side } from './position.js';
import { parseUciMove, toUci } from './uci.js';

/**
 * Exercise feedback from the board alone (no engine): the exchange count on the square
 * where material changes hands, and a verdict on the move the player tried first.
 */

/** Attackers and defenders on one square, and what the capturing side nets. */
export interface ExchangeCount {
  square: string;
  /** The piece that can be won. */
  piece: Role;
  /** 'win': the player wins it; 'lose': the player loses it. */
  side: 'win' | 'lose';
  /** Pieces of the capturing side attacking the square, cheapest first. */
  attackers: Role[];
  /** Pieces defending it, cheapest first. */
  defenders: Role[];
  /** Points the capturing side nets after all recaptures (static exchange). */
  net: number;
  /** SAN of the capture the count is made before, when it comes from a line. */
  capture: string | null;
}

const ORDER: Record<Role, number> = { pawn: 1, knight: 2, bishop: 3, rook: 4, queen: 5, king: 6 };
const roles = (pos: Chess, set: Iterable<number>): Role[] =>
  [...set].map((sq) => pos.board.getRole(sq)!).sort((a, b) => ORDER[a] - ORDER[b]);

/** The count for capturing on `square` by `capturer` in `pos` (before the capture). */
function countAt(
  pos: Chess,
  square: number,
  capturer: Side,
  player: Side,
  capture: string | null,
): ExchangeCount | null {
  const piece = pos.board.get(square);
  if (!piece || piece.color === capturer) return null;
  const occ = pos.board.occupied;
  return {
    square: makeSquare(square),
    piece: piece.role,
    side: capturer === player ? 'win' : 'lose',
    attackers: roles(pos, attackersTo(pos.board, square, capturer, occ)),
    defenders: roles(pos, attackersTo(pos.board, square, piece.color, occ)),
    net: see(pos.board, square, capturer),
    capture,
  };
}

/**
 * The first capture by `capturer` along a SAN line (within `maxPlies`) that nets at least a
 * point, counted in the position just before it. Recaptures are skipped (a trade).
 */
export function lineExchange(
  fen: string,
  san: string[],
  capturer: Side,
  maxPlies = 6,
  /** Whose point of view the count takes (default: the side to move in `fen`). */
  player?: Side,
): ExchangeCount | null {
  const pos = positionFromFen(fen);
  const viewer = player ?? pos.turn;
  // Square of the previous move when it was a capture: taking back there is a trade, not a win.
  let lastCapture: number | null = null;
  for (const s of san.slice(0, maxPlies)) {
    const move = parseSan(pos, s);
    if (!move) return null;
    const isCapture = 'from' in move && pos.board.has(move.to);
    if (pos.turn === capturer && isCapture && move.to !== lastCapture) {
      const count = countAt(pos, move.to, capturer, viewer, s);
      if (count && count.net >= 1) return count;
    }
    lastCapture = isCapture ? move.to : null;
    pos.play(move);
  }
  return null;
}

/** Every legal move in `pos`, pawns promoting to a queen. */
export function legalMoves(pos: Chess): Move[] {
  const out: Move[] = [];
  for (const [from, dests] of pos.allDests()) {
    const pawn = pos.board.getRole(from) === 'pawn';
    for (const to of dests) {
      const last = squareRank(to) === 0 || squareRank(to) === 7;
      out.push(pawn && last ? { from, to, promotion: 'queen' } : { from, to });
    }
  }
  return out;
}

/** SAN of a mating move for the side to move, if there is a mate in one. */
export function mateInOne(pos: Chess): string | null {
  for (const m of legalMoves(pos)) {
    const next = pos.clone();
    next.play(m);
    if (next.isCheckmate()) return makeSanAndPlay(pos.clone(), m);
  }
  return null;
}

/** Most the opponent can net by a legal capture after a move: [points, square]. */
function worstLoss(pos: Chess, side: Side, capturedValue: number, movedTo: number) {
  const legalTargets = new Set(legalMoves(pos).map((m) => ('from' in m ? m.to : -1)));
  let best: { net: number; square: number } | null = null;
  for (const h of hangingPieces(pos.board, side)) {
    const sq = parseSquare(h.square)!;
    if (!legalTargets.has(sq)) continue;
    // A piece that just captured something brings that back into the count.
    const net = h.gain - (sq === movedTo ? capturedValue : 0);
    if (net >= 1 && (!best || net > best.net)) best = { net, square: sq };
  }
  return best;
}

export type MoveVerdictKind = 'best' | 'good' | 'allows_mate' | 'slip' | 'misses';

export interface MoveVerdict {
  kind: MoveVerdictKind;
  san: string;
  /** The same move as the original mistake in the game. */
  gameMove: boolean;
  /** For allows_mate: the mating reply. */
  mateSan?: string;
  /** For slip: the count on the piece it leaves to be taken. */
  exchange?: ExchangeCount;
}

/**
 * Rate the player's first try. Correct moves are best or good. Otherwise, from the board:
 * a slip if it allows mate in one or leaves more material to be taken than the best move
 * does; else it misses the point.
 */
export function moveVerdict(
  fen: string,
  uci: string,
  grade: 'best' | 'acceptable' | 'incorrect',
  bestUci: string,
  gameUci: string | null,
): MoveVerdict | null {
  const pos = positionFromFen(fen);
  const move = parseUciMove(pos, uci);
  if (!move || !('from' in move)) return null;
  const side = pos.turn;
  const san = makeSanAndPlay(pos.clone(), move);
  const gameMove = gameUci !== null && toUci(pos, move) === gameUci;
  if (grade === 'best') return { kind: 'best', san, gameMove };
  if (grade === 'acceptable') return { kind: 'good', san, gameMove };

  const after = pos.clone();
  after.play(move);
  if (after.isCheckmate()) return { kind: 'good', san, gameMove };
  const mate = mateInOne(after);
  if (mate) return { kind: 'allows_mate', san, gameMove, mateSan: mate };

  const captured = pos.board.getRole(move.to);
  const loss = worstLoss(after, side, captured ? PIECE_VALUE[captured] : 0, move.to);
  // Compare with the best move: a loss the best move can't avoid either isn't a slip.
  let bestLoss = 0;
  const best = parseUciMove(pos, bestUci);
  if (best && 'from' in best) {
    const afterBest = pos.clone();
    afterBest.play(best);
    const bestCaptured = pos.board.getRole(best.to);
    bestLoss =
      worstLoss(afterBest, side, bestCaptured ? PIECE_VALUE[bestCaptured] : 0, best.to)?.net ?? 0;
  }
  if (loss && loss.net > bestLoss) {
    const exchange = countAt(after, loss.square, opposite(side), side, null);
    if (exchange) return { kind: 'slip', san, gameMove, exchange: { ...exchange, net: loss.net } };
  }
  return { kind: 'misses', san, gameMove };
}

const NAMES: Record<Role, string> = {
  pawn: 'pawn',
  knight: 'knight',
  bishop: 'bishop',
  rook: 'rook',
  queen: 'queen',
  king: 'king',
};
const listOf = (rs: Role[]) => (rs.length ? rs.map((r) => NAMES[r]).join(', ') : 'nothing');
const points = (n: number) => `${n} point${n === 1 ? '' : 's'}`;

/** "c4: your bishop, attacked by pawn, knight (2), defended by queen (1). You lose 3 points." */
export function exchangeText(c: ExchangeCount): string {
  const whose = c.side === 'win' ? 'their' : 'your';
  const outcome = c.side === 'win' ? `You win ${points(c.net)}` : `You lose ${points(c.net)}`;
  return (
    `${c.square}: ${whose} ${NAMES[c.piece]}, attacked by ${listOf(c.attackers)} (${c.attackers.length}), ` +
    `defended by ${listOf(c.defenders)} (${c.defenders.length}). ${outcome}.`
  );
}

/** One line on the player's first move, e.g. "Bd3: a slip. It leaves your knight on e5 to be taken." */
export function verdictText(v: MoveVerdict, gameSeverity: string | null): string {
  const game = v.gameMove
    ? ` The same move as in the game${gameSeverity ? `, a ${gameSeverity}` : ''}.`
    : '';
  return verdictBody(v) + game;
}

function verdictBody(v: MoveVerdict): string {
  switch (v.kind) {
    case 'best':
      return `${v.san}: the best move.`;
    case 'good':
      return `${v.san}: good, it works too.`;
    case 'allows_mate':
      return `${v.san}: a slip. It allows mate in one (${v.mateSan}).`;
    case 'slip':
      return `${v.san}: a slip. It leaves your ${NAMES[v.exchange!.piece]} on ${v.exchange!.square} to be taken.`;
    case 'misses':
      return `${v.san}: nothing hangs after it, but it misses what the position offers.`;
  }
}
