import { parseComment, parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import type { Position } from 'chessops/chess';
import { fenOf, positionKey, type Side } from './position.js';
import { toUci } from './uci.js';

export interface PositionRecord {
  /** 0 = starting position; ply n = position after the n-th half-move. */
  ply: number;
  fen: string;
  positionKey: string;
  /** Move that led to this position (null at ply 0). */
  moveUci: string | null;
  moveSan: string | null;
  /** Clock of the side that just moved, from [%clk], if present. */
  clockMs: number | null;
}

export type GameOutcome = 'checkmate' | 'stalemate' | 'insufficient_material' | null;

export interface ParsedGame {
  /** The game's PGN text exactly as supplied. */
  pgn: string;
  headers: Record<string, string>;
  startFen: string;
  positions: PositionRecord[];
  /** Terminal state of the final position, if any. */
  finalState: GameOutcome;
}

export type GameParseResult =
  | { ok: true; game: ParsedGame }
  | { ok: false; index: number; error: string; headers: Record<string, string> };

export const MAX_PLIES = 1000;

/**
 * Split a PGN file into the raw text of each game, so each game's original
 * text can be stored verbatim. A new game starts at a tag line that follows movetext.
 */
export function splitPgn(text: string): string[] {
  const games: string[] = [];
  let current: string[] = [];
  let inMovetext = false;
  for (const line of withoutBom(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[') && inMovetext) {
      games.push(current.join('\n').trim());
      current = [];
      inMovetext = false;
    }
    if (trimmed && !trimmed.startsWith('[') && !trimmed.startsWith('%')) inMovetext = true;
    current.push(line);
  }
  const last = current.join('\n').trim();
  if (last) games.push(last);
  return games;
}

function sideOf(pos: Position): Side {
  return pos.turn;
}

function finalState(pos: Position): GameOutcome {
  if (pos.isCheckmate()) return 'checkmate';
  if (pos.isStalemate()) return 'stalemate';
  if (pos.isInsufficientMaterial()) return 'insufficient_material';
  return null;
}

/** Parse one game's PGN text and replay its mainline into positions. */
export function parseGame(pgn: string, index = 0): GameParseResult {
  const games = parsePgn(pgn);
  const game = games[0];
  if (!game || games.length !== 1) {
    return { ok: false, index, error: 'Expected exactly one game', headers: {} };
  }
  const headers = Object.fromEntries(game.headers);
  const variant = headers.Variant?.toLowerCase();
  if (variant && !['standard', 'chess', 'from position'].includes(variant)) {
    return { ok: false, index, error: `Unsupported variant: ${headers.Variant}`, headers };
  }
  const start = startingPosition(game.headers);
  if (start.isErr) {
    return {
      ok: false,
      index,
      error: `Invalid starting position: ${start.error.message}`,
      headers,
    };
  }

  const pos = start.value;
  const startFen = fenOf(pos);
  const positions: PositionRecord[] = [
    {
      ply: 0,
      fen: startFen,
      positionKey: positionKey(pos),
      moveUci: null,
      moveSan: null,
      clockMs: null,
    },
  ];

  let ply = 0;
  for (const node of game.moves.mainline()) {
    ply++;
    if (ply > MAX_PLIES)
      return { ok: false, index, error: `Game exceeds ${MAX_PLIES} plies`, headers };
    const move = parseSan(pos, node.san);
    if (!move) {
      const moveNo = Math.ceil(ply / 2);
      const dots = sideOf(pos) === 'white' ? '.' : '...';
      return { ok: false, index, error: `Illegal move ${moveNo}${dots} ${node.san}`, headers };
    }
    const uci = toUci(pos, move);
    const san = makeSan(pos, move);
    pos.play(move);
    const clock = (node.comments ?? [])
      .map((c) => parseComment(c).clock)
      .find((c) => c !== undefined);
    positions.push({
      ply,
      fen: fenOf(pos),
      positionKey: positionKey(pos),
      moveUci: uci,
      moveSan: san,
      clockMs: clock === undefined ? null : Math.round(clock * 1000),
    });
  }

  return { ok: true, game: { pgn, headers, startFen, positions, finalState: finalState(pos) } };
}

/** Parse every game in a (possibly multi-game) PGN text. */
export function parseGames(text: string): GameParseResult[] {
  return splitPgn(text).map((chunk, i) => parseGame(chunk, i));
}

function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Notes by ply as stored on a game ({"12": "text"}). */
export type GameNotes = Record<string, string>;

/** A game's notes: the stored ones (e.g. from a study), else the comments in its own PGN. */
export function gameNotes(stored: GameNotes | null, pgn: string): GameNotes {
  return stored ?? Object.fromEntries(pgnComments(pgn));
}

/**
 * The player's note on an exercise for their move at `ply`: a comment on the position before
 * it (after the opponent's move) and on the move itself, joined.
 */
export function noteForPly(notes: GameNotes, ply: number): string | null {
  const parts = [notes[String(ply - 1)], notes[String(ply)]].filter((t): t is string => !!t);
  return parts.length ? parts.join(' / ') : null;
}

/**
 * The text comments on the mainline (the player's own notes), by ply. Engine and clock
 * commands such as [%clk] and [%eval] are stripped; comments left empty are skipped.
 */
export function pgnComments(pgn: string): Map<number, string> {
  const out = new Map<number, string>();
  const game = parsePgn(pgn)[0];
  if (!game) return out;
  let ply = 0;
  for (const node of game.moves.mainline()) {
    ply++;
    const text = (node.comments ?? [])
      .map((c) => parseComment(c).text.trim())
      .filter(Boolean)
      .join(' ');
    if (text) out.set(ply, text);
  }
  return out;
}
