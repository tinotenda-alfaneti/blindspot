/**
 * Chess CCTV: a four-step pre-move routine (Observe, Threats, Candidates, Calculate).
 * The player answers every step before seeing the engine; each step is graded on its own so
 * threat-recognition problems can be told apart from calculation and decision problems.
 */
import type { Position } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import { makeSquare, opposite, parseSquare } from 'chessops/util';
import { attackersTo, hangingPieces, type HangingPiece } from './material.js';
import { positionFromFen } from './position.js';
import { gradeAttempt, type Grade } from './training.js';
import { parseUciMove, toUci } from './uci.js';

export interface SanMove {
  uci: string;
  san: string;
}

export interface CctvTruth {
  /** The opponent's move that led to the position. */
  lastMove: SanMove;
  /** Squares of the player's pieces attacked now that were not attacked before that move. */
  newlyAttacked: string[];
  /** The player's king is in check. */
  inCheck: boolean;
  /** Pieces the opponent could win by capturing (static exchange), most valuable first. */
  threatened: HangingPiece[];
  /** Moves that would mate if the opponent could move again (null-move probe). */
  mateThreats: SanMove[];
}

function isAttacked(pos: Position, square: number): boolean {
  const them = opposite(pos.turn);
  return attackersTo(pos.board, square, them, pos.board.occupied).nonEmpty();
}

/** Opponent moves that give mate if the player "passes". Empty when the player is in check. */
export function mateThreats(fen: string): SanMove[] {
  const pos = positionFromFen(fen);
  if (pos.isCheck()) return [];
  const probe = pos.clone();
  probe.turn = opposite(pos.turn);
  probe.epSquare = undefined;
  const out: SanMove[] = [];
  for (const [from, dests] of probe.allDests()) {
    for (const to of dests) {
      const role = probe.board.getRole(from);
      const lastRank = to >> 3 === 0 || to >> 3 === 7;
      const move = {
        from,
        to,
        promotion: role === 'pawn' && lastRank ? ('queen' as const) : undefined,
      };
      const after = probe.clone();
      const uci = toUci(probe, move);
      const san = makeSanAndPlay(after, move);
      if (after.isCheckmate()) out.push({ uci, san });
    }
  }
  return out;
}

/** Everything the four steps are graded against. Null if the last move does not fit the FENs. */
export function cctvTruth(prevFen: string, lastMoveUci: string, fen: string): CctvTruth | null {
  const prev = positionFromFen(prevFen);
  const move = parseUciMove(prev, lastMoveUci);
  if (!move) return null;
  const san = makeSanAndPlay(prev.clone(), move);
  const pos = positionFromFen(fen);
  const me = pos.turn;

  const newlyAttacked: string[] = [];
  // In `prev` the opponent is to move, so view it with the player to move for the attack test.
  const before = prev.clone();
  before.turn = me;
  for (const sq of pos.board[me]) {
    if (pos.board.getRole(sq) === 'king' && !pos.isCheck()) continue;
    if (!isAttacked(pos, sq)) continue;
    const wasMine = prev.board.get(sq)?.color === me;
    if (!wasMine || !isAttacked(before, sq)) newlyAttacked.push(makeSquare(sq));
  }

  return {
    lastMove: { uci: toUci(prev, move), san },
    newlyAttacked: newlyAttacked.sort(),
    inCheck: pos.isCheck(),
    threatened: hangingPieces(pos.board, me),
    mateThreats: mateThreats(fen),
  };
}

export interface CctvAnswer {
  /** Step 1: squares of own pieces the player thinks the last move newly attacks. */
  observed: string[];
  /** Step 2: squares of own pieces the player thinks are under threat. */
  threatened: string[];
  /** Step 2: the player thinks the opponent threatens mate. */
  mateThreat: boolean;
  /** Step 3: up to three candidate moves (UCI). */
  candidates: string[];
  /** Step 4: the chosen move and the opponent's expected best reply. */
  move: string;
  reply: string | null;
}

export interface CctvKey {
  fen: string;
  bestUci: string;
  acceptableUci: string[];
  /** Engine principal variations from the position, best first. */
  lines: string[][];
}

export interface CctvResult {
  observed: boolean;
  threatIdentified: boolean;
  /** Null when no piece was hanging. */
  hangingRecognised: boolean | null;
  candidatesRelevant: boolean;
  decisionReasonable: boolean;
  /** Null when the engine has no line for the chosen move, so its best reply is unknown. */
  replyAnticipated: boolean | null;
  moveGrade: Grade;
  moveSan: string;
  /** The engine's best reply to the chosen move, when known. */
  expectedReply: SanMove | null;
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

function normalise(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const m = parseUciMove(pos, uci);
  return m ? toUci(pos, m) : null;
}

export class IllegalCctvMove extends Error {}

/** Grade all four steps. Throws IllegalCctvMove if a candidate, the move or the reply is illegal. */
export function gradeCctv(truth: CctvTruth, key: CctvKey, a: CctvAnswer): CctvResult {
  const squares = (xs: string[]) => [...new Set(xs.filter((s) => parseSquare(s) !== undefined))];
  const observed = squares(a.observed);
  const marked = squares(a.threatened);

  const graded = gradeAttempt(key, a.move);
  if (!graded) throw new IllegalCctvMove('The chosen move is not legal');
  const candidates = a.candidates.map((c) => {
    const u = normalise(key.fen, c);
    if (!u) throw new IllegalCctvMove('A candidate move is not legal');
    return u;
  });

  let replyAnticipated: boolean | null = null;
  let expectedReply: SanMove | null = null;
  const line = key.lines.find((pv) => pv[0] === graded.moveUci && pv.length > 1);
  if (line) {
    const after = positionFromFen(key.fen);
    after.play(parseUciMove(after, graded.moveUci)!);
    const replyMove = parseUciMove(after, line[1]!);
    if (replyMove) {
      expectedReply = {
        uci: toUci(after, replyMove),
        san: makeSanAndPlay(after.clone(), replyMove),
      };
    }
  }
  if (a.reply !== null) {
    const after = positionFromFen(key.fen);
    after.play(parseUciMove(after, graded.moveUci)!);
    const r = parseUciMove(after, a.reply);
    if (!r) throw new IllegalCctvMove('The expected reply is not legal');
    if (expectedReply) replyAnticipated = toUci(after, r) === expectedReply.uci;
  } else if (expectedReply) {
    replyAnticipated = false;
  }

  const hanging = truth.threatened.map((h) => h.square);
  const mainTarget = hanging[0];
  const threatIdentified = truth.mateThreats.length
    ? a.mateThreat
    : mainTarget
      ? marked.includes(mainTarget)
      : marked.length === 0 && !a.mateThreat;

  return {
    observed: sameSet(observed, truth.newlyAttacked),
    threatIdentified,
    hangingRecognised: hanging.length ? hanging.every((s) => marked.includes(s)) : null,
    candidatesRelevant: candidates.some((c) => key.acceptableUci.includes(c) || c === key.bestUci),
    decisionReasonable: graded.grade !== 'incorrect',
    replyAnticipated,
    moveGrade: graded.grade,
    moveSan: graded.moveSan,
    expectedReply,
  };
}
