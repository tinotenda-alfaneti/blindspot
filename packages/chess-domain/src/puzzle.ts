import type { Chess } from 'chessops/chess';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { lineMaterialSwing } from './classify.js';
import { fenOf, positionFromFen, type Side } from './position.js';
import { cctvScan, type CctvScan } from './scan.js';
import { parseUciMove, toUci } from './uci.js';

/**
 * Multi-move exercises. The player plays the whole winning sequence; the opponent's
 * replies come from the engine line. Pure functions: the server checks each step so
 * the solution never has to be sent before the player gives up.
 */

export interface PuzzleMove {
  san: string;
  uci: string;
}

export interface PuzzleSpec {
  fen: string;
  /** Engine solution line from `fen`, in SAN (player, opponent, player, …). */
  solution: string[];
  /** First moves that count as correct (the best move and near-equal alternatives). */
  acceptableUci: string[];
}

export type PuzzleStep =
  | { status: 'continue'; reply: PuzzleMove }
  | { status: 'solved'; alternative: boolean }
  | { status: 'wrong' }
  | { status: 'illegal' };

const isMate = (pos: Chess) => pos.isCheckmate();

/**
 * The part of the solution the player must find. It ends on a player move: at mate;
 * otherwise at the later of (a) the earliest player move where the line's material
 * gain is complete and (b) the end of an unbroken run of forcing player moves (checks
 * and captures) from the start, so sacrifices are followed through to the point.
 * A quiet first move is asked through the first check or capture that follows (its
 * point, e.g. the fork it sets up), within the next two player moves. Only when there
 * is none is the first move alone asked.
 */
export function puzzleLine(fen: string, solution: string[]): PuzzleMove[] {
  const pos = positionFromFen(fen);
  const side: Side = pos.turn;
  const moves: PuzzleMove[] = [];
  for (const san of solution) {
    const move = parseSan(pos, san);
    if (!move) break;
    const uci = toUci(pos, move);
    pos.play(move);
    moves.push({ san, uci });
    if (isMate(pos)) return moves;
  }
  // Material gain after each player move (even index), with the recapture counted.
  const ucis = moves.map((m) => m.uci);
  let best = 0;
  let end = 1;
  for (let i = 0; i < moves.length; i += 2) {
    const swing = lineMaterialSwing(fen, ucis.slice(0, i + 1), side, i + 1);
    if (swing > best) {
      best = swing;
      end = i + 1;
    }
  }
  // Forcing run: every player move so far is a check or a capture.
  for (let i = 0; i < moves.length; i += 2) {
    if (!/[x+#]/.test(moves[i]!.san)) break;
    end = Math.max(end, i + 1);
  }
  // Quiet first move: follow it to the first check or capture it prepares.
  const forcing = (i: number) => /[x+#]/.test(moves[i]?.san ?? '');
  if (end === 1 && moves.length > 0 && !forcing(0)) {
    for (let i = 2; i < Math.min(moves.length, 5); i += 2) {
      if (forcing(i)) {
        end = i + 1;
        break;
      }
    }
  }
  return moves.slice(0, Math.max(1, end));
}

/** Number of moves the player has to find. */
export const playerMoveCount = (line: PuzzleMove[]) => Math.ceil(line.length / 2);

/**
 * Check the player's moves so far (their moves only, in order). Earlier moves are
 * re-validated, so the server needs no session state.
 */
export function checkPuzzle(spec: PuzzleSpec, playerMoves: string[]): PuzzleStep {
  const line = puzzleLine(spec.fen, spec.solution);
  if (line.length === 0 || playerMoves.length === 0) return { status: 'wrong' };
  const pos = positionFromFen(spec.fen);
  for (let k = 0; k < playerMoves.length; k++) {
    const idx = 2 * k;
    const move = parseUciMove(pos, playerMoves[k]!);
    if (!move) return { status: 'illegal' };
    const uci = toUci(pos, move);
    const expected = line[idx];
    const onLine = expected?.uci === uci;
    const firstOk = idx === 0 && spec.acceptableUci.includes(uci);
    const after = pos.clone();
    after.play(move);
    const mates = isMate(after);
    if (!onLine && !firstOk && !mates) return { status: 'wrong' };
    pos.play(move);
    if (mates) return { status: 'solved', alternative: false };
    // A different good first move: the engine line no longer applies, so it counts.
    if (!onLine) return { status: 'solved', alternative: true };
    if (idx + 1 >= line.length) return { status: 'solved', alternative: false };
    const reply = line[idx + 1]!;
    const replyMove = parseUciMove(pos, reply.uci);
    if (!replyMove) return { status: 'solved', alternative: false };
    pos.play(replyMove);
    if (k === playerMoves.length - 1) return { status: 'continue', reply };
  }
  return { status: 'wrong' };
}

export type HintLevel = 1 | 2 | 3;

export interface PuzzleHintStep {
  level: HintLevel;
  /** Level 1: the CCTV scan of the position to solve. */
  scan: CctvScan | null;
  /** Level 2 and up: the square of the piece to move. */
  square: string | null;
  /** Level 3: the move itself. */
  san: string | null;
}

/**
 * Hints in steps for the player's next move, after `done` correct moves: first the CCTV
 * scan (what to look at), then the piece, then the move.
 */
export function puzzleHintStep(spec: PuzzleSpec, done: number, level: HintLevel): PuzzleHintStep {
  const line = puzzleLine(spec.fen, spec.solution);
  const next = line[2 * done];
  const pos = positionFromFen(spec.fen);
  for (const m of line.slice(0, 2 * done)) {
    const move = parseUciMove(pos, m.uci);
    if (!move) break;
    pos.play(move);
  }
  return {
    level,
    scan: level === 1 ? cctvScan(fenOf(pos)) : null,
    square: level >= 2 ? (next?.uci.slice(0, 2) ?? null) : null,
    san: level === 3 ? (next?.san ?? null) : null,
  };
}

/** SAN for a UCI move in a position (null if illegal). */
export function sanOf(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen);
  const move = parseUciMove(pos, uci);
  return move ? makeSanAndPlay(pos, move) : null;
}
