import type { Board } from 'chessops/board';
import { opposite, parseSquare } from 'chessops/util';
import { lineMaterialSwing, lineWin, mateFor, sanLine } from './classify.js';
import type { EngineLine } from './engine.js';
import { hangingPieces } from './material.js';
import { followBook, type BookResult, type OpeningBook } from './opening-book.js';
import { findMotif, type Motif } from './motifs.js';
import { gamePhase, type Phase } from './phase.js';
import { positionFromFen, terminalState, type Side } from './position.js';

/**
 * Per-game statistics behind the Progress "Insights" tab: move accuracy by phase,
 * pawn structure and endgame type, tactical chances found and allowed, and how
 * the endgame was entered. Everything comes from the stored engine lines and the board.
 */

/** Lichess' move accuracy (0–100) from the mover's win-chance drop. */
export function moveAccuracy(drop: number): number {
  const a =
    103.1668100711649 * Math.exp(-0.04354415386753951 * Math.max(0, drop)) - 3.166924740191411;
  return Math.max(0, Math.min(100, a));
}

/**
 * Accuracy over many moves: the average of the mean and the harmonic mean (as Lichess
 * does for a game), so one big blunder counts for more than many small slips. Moves
 * below 10% count as 10% in the harmonic mean, so a single 0 doesn't wipe out the rest.
 */
export interface AccuracySum {
  n: number;
  sum: number;
  inv: number;
}
export const emptyAccuracy = (): AccuracySum => ({ n: 0, sum: 0, inv: 0 });
export function addAccuracy(a: AccuracySum, value: number): void {
  a.n++;
  a.sum += value;
  a.inv += 1 / Math.max(value, 10);
}
export function mergeAccuracy(a: AccuracySum, b: AccuracySum): void {
  a.n += b.n;
  a.sum += b.sum;
  a.inv += b.inv;
}
export function accuracyValue(a: AccuracySum): number | null {
  if (a.n === 0) return null;
  return (a.sum / a.n + a.n / a.inv) / 2;
}

export type Structure = 'open' | 'semi_open' | 'closed';

/**
 * Centre pawn structure from the d- and e-files: closed when a white pawn stands
 * directly against a black pawn there, open when at most two centre pawns are left,
 * otherwise semi-open.
 */
export function pawnStructure(board: Board): Structure {
  let pawns = 0;
  let locked = false;
  for (const file of [3, 4]) {
    for (let rank = 0; rank < 8; rank++) {
      const sq = rank * 8 + file;
      if (board.getRole(sq) !== 'pawn') continue;
      pawns++;
      if (
        rank < 7 &&
        board.getColor(sq) === 'white' &&
        board.getRole(sq + 8) === 'pawn' &&
        board.getColor(sq + 8) === 'black'
      )
        locked = true;
    }
  }
  if (locked) return 'closed';
  return pawns <= 2 ? 'open' : 'semi_open';
}

export type EndgameKind = 'pawn' | 'rook' | 'queen' | 'minor' | 'other';

/** What kind of ending, from the pieces other than kings and pawns (both sides). */
export function endgameKind(board: Board): EndgameKind {
  const roles = new Set<string>();
  for (const sq of board.occupied) {
    const r = board.getRole(sq)!;
    if (r !== 'king' && r !== 'pawn') roles.add(r === 'knight' || r === 'bishop' ? 'minor' : r);
  }
  if (roles.size === 0) return 'pawn';
  if (roles.size > 1) return 'other';
  return [...roles][0] as EndgameKind;
}

export const TACTIC_KINDS = [
  'checkmate',
  'free_piece',
  'fork',
  'pin',
  'discovery',
  'defender',
  'trapped',
  'other',
] as const;
export type TacticKind = (typeof TACTIC_KINDS)[number];

const MOTIF_KIND: Record<Motif, TacticKind> = {
  back_rank_mate: 'checkmate',
  smothered_mate: 'checkmate',
  fork: 'fork',
  pin: 'pin',
  skewer: 'pin',
  discovered_check: 'discovery',
  discovered_attack: 'discovery',
  double_check: 'discovery',
  removing_defender: 'defender',
  overloaded: 'defender',
  deflection: 'defender',
  trapped_piece: 'trapped',
  attraction: 'other',
  interference: 'other',
  clearance: 'other',
  promotion: 'other',
};

/** A tactic needs to win at least this much (pawns) along the line, or mate. */
export const TACTIC_MIN_GAIN = 2;
/** Mates up to this many moves count as a checkmate chance. */
export const TACTIC_MAX_MATE = 5;
/** The previous move must have thrown away this much (win %) for a chance to exist. */
export const CHANCE_DROP = 15;
/** Playing the chance: the move loses less than this (win %), i.e. not even an inaccuracy. */
export const FOUND_MARGIN = 10;

/**
 * The tactic `side` has in `line` (from `fen`), or null when the line neither mates
 * soon nor wins material. A first-move capture of an undefended piece is a free piece;
 * otherwise the motif is named from the board (see motifs.ts), or 'other'.
 */
export function tacticKind(fen: string, line: EngineLine, side: Side): TacticKind | null {
  if (line.pv.length === 0) return null;
  const mate = mateFor(line, side);
  if (mate !== null && mate > 0 && mate <= TACTIC_MAX_MATE) return 'checkmate';
  if (mate !== null && mate < 0) return null;
  if (lineMaterialSwing(fen, line.pv, side, 6) < TACTIC_MIN_GAIN) return null;
  const board = positionFromFen(fen).board;
  const to = line.pv[0]!.slice(2, 4);
  if (
    parseSquare(to) !== undefined &&
    hangingPieces(board, opposite(side)).some((h) => h.square === to && h.gain >= TACTIC_MIN_GAIN)
  )
    return 'free_piece';
  const hit = findMotif(fen, line.pv, side, 10);
  return hit ? MOTIF_KIND[hit.motif] : 'other';
}

export interface InsightPosition {
  ply: number;
  /** Position after `ply` (ply 0: the start). */
  fen: string;
  /** The move that led to this position (null at ply 0). */
  moveUci: string | null;
  /** SAN of that move, and the position key (needed for the opening book). */
  moveSan?: string | null;
  positionKey?: string;
}

export interface GameInsightInput {
  player: Side;
  /** Every position of the game, by ply, from 0. */
  positions: InsightPosition[];
  /** Engine lines (White POV, best first) for the position after each ply. */
  evals: Map<number, EngineLine[]>;
  /** Opening theory to follow the game through (optional). */
  book?: OpeningBook;
}

export interface InsightMove {
  /** Ply of the player's move. */
  ply: number;
  phase: Phase;
  accuracy: number;
  /** Win chances (0–100) for the player before the move, and how much the move lost. */
  winBefore: number;
  drop: number;
  structure: Structure;
  pawnMove: boolean;
  /** Set in the endgame phase. */
  endgame: EndgameKind | null;
}

export interface TacticChance {
  /** Ply of the move that could play the tactic. */
  ply: number;
  kind: TacticKind;
  /** The side to move played it (or something just as good). */
  found: boolean;
  /** SAN of the engine's first move. */
  bestSan: string;
}

export interface GameInsights {
  moves: InsightMove[];
  /** The player's tactical chances. */
  chances: TacticChance[];
  /** Chances the player's moves gave the opponent. */
  allowed: TacticChance[];
  /** The player's win chances when the endgame began (null: no endgame). */
  endgameEntry: { ply: number; win: number } | null;
  /** How the game went through the opening book (null: no book, or a non-standard start). */
  book: (BookResult & { leftSan: string | null }) | null;
}

const turnOf = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** Win chances for `mover` after playing `uci` from position `i` (null when unknown). */
function winAfterMove(input: GameInsightInput, i: number, uci: string, mover: Side): number | null {
  const played = input.evals.get(i)?.find((l) => l.pv[0] === uci);
  if (played) return lineWin(played, mover);
  const after = input.evals.get(i + 1)?.[0];
  if (after) return lineWin(after, mover);
  const terminal = terminalState(input.positions[i + 1]!.fen);
  if (terminal === 'checkmate') return 100;
  if (terminal === 'stalemate') return 50;
  return null;
}

export function gameInsights(input: GameInsightInput): GameInsights {
  const { player, positions, evals } = input;
  const out: GameInsights = {
    moves: [],
    chances: [],
    allowed: [],
    endgameEntry: null,
    book: null,
  };
  if (input.book && positions.every((p) => p.positionKey)) {
    const b = followBook(
      input.book,
      positions.map((p) => p.positionKey!),
      player,
    );
    if (b)
      out.book = {
        ...b,
        leftSan: b.leftPly === null ? null : (positions[b.leftPly]?.moveSan ?? null),
      };
  }
  for (let i = 0; i + 1 < positions.length; i++) {
    const fen = positions[i]!.fen;
    const uci = positions[i + 1]!.moveUci;
    const best = evals.get(i)?.[0];
    if (!uci || !best) continue;
    const mover = turnOf(fen);
    const phase = gamePhase(fen);
    if (phase === 'endgame' && !out.endgameEntry)
      out.endgameEntry = { ply: i, win: lineWin(best, player) };

    const winBefore = lineWin(best, mover);
    const winAfter = winAfterMove(input, i, uci, mover);
    if (winAfter === null) continue;
    const drop = Math.max(0, winBefore - winAfter);

    // A chance exists only when the previous move gave something away (so recaptures
    // in an even trade don't count) and the best line mates or wins material.
    const prevBest = evals.get(i - 1)?.[0];
    if (prevBest) {
      const prevMover = opposite(mover);
      const given = lineWin(prevBest, prevMover) - lineWin(best, prevMover);
      const kind = given >= CHANCE_DROP ? tacticKind(fen, best, mover) : null;
      if (kind) {
        const chance: TacticChance = {
          ply: i + 1,
          kind,
          found: drop < FOUND_MARGIN,
          bestSan: sanLine(fen, best.pv, 1)[0] ?? best.pv[0]!,
        };
        (mover === player ? out.chances : out.allowed).push(chance);
      }
    }

    if (mover !== player) continue;
    const pos = positionFromFen(fen);
    const from = parseSquare(uci.slice(0, 2));
    out.moves.push({
      ply: i + 1,
      phase,
      accuracy: moveAccuracy(drop),
      winBefore,
      drop,
      structure: pawnStructure(pos.board),
      pawnMove: from !== undefined && pos.board.getRole(from) === 'pawn',
      endgame: phase === 'endgame' ? endgameKind(pos.board) : null,
    });
  }
  return out;
}

/**
 * The opening's family: "Italian Game" from "Italian Game: Two Knights Defense, Modern"
 * (Lichess) and "Bishops Opening" from "Bishops Opening Berlin Defense" (Chess.com,
 * whose names have no colon): the name up to its first Opening/Game/Defense/... word.
 */
export function openingFamily(name: string): string {
  const head = name.split(/[:,]/)[0]!.trim();
  const m = /^(.*?\b(?:Opening|Game|Defen[cs]e|Gambit|Attack|System))\b/.exec(head);
  return m ? m[1]! : head;
}
