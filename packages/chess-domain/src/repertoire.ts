/**
 * Opening repertoire: a set of moves per colour, keyed by the position they are played from,
 * so transpositions share one entry. Pure helpers to import a PGN (with variations), find the
 * line to a position, and compare a played game with the repertoire.
 */
import type { Position } from 'chessops/chess';
import {
  parseComment,
  parsePgn,
  startingPosition,
  type ChildNode,
  type PgnNodeData,
} from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import { fenOf, positionKey, type Side } from './position.js';
import { toUci } from './uci.js';

export const REPERTOIRE_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Depth cap for imported repertoire lines (plies), to keep files sane. */
export const MAX_REPERTOIRE_PLIES = 60;

export interface RepertoireMove {
  /** Position key the move is played from. */
  parentKey: string;
  fenBefore: string;
  uci: string;
  san: string;
  /** Position key after the move. */
  positionKey: string;
  fenAfter: string;
  /** Whose move it is: the player's own move or the opponent's. */
  mover: Side;
  comment: string;
}

export interface RepertoireImport {
  moves: RepertoireMove[];
  errors: string[];
}

function commentOf(data: PgnNodeData): string {
  return (data.comments ?? [])
    .map((c) => parseComment(c).text.trim())
    .filter(Boolean)
    .join(' ');
}

/** Every move of every game and variation in a PGN, deduplicated by (position, move). */
export function parseRepertoirePgn(pgn: string): RepertoireImport {
  const seen = new Map<string, RepertoireMove>();
  const errors: string[] = [];
  parsePgn(pgn).forEach((game, gi) => {
    const start = startingPosition(game.headers);
    if (start.isErr) {
      errors.push(`Game ${gi + 1}: invalid starting position`);
      return;
    }
    const walk = (pos: Position, node: ChildNode<PgnNodeData>, ply: number, path: string) => {
      if (ply > MAX_REPERTOIRE_PLIES) return;
      const move = parseSan(pos, node.data.san);
      if (!move) {
        errors.push(`Game ${gi + 1}: illegal move ${node.data.san} after ${path || 'the start'}`);
        return;
      }
      const fenBefore = fenOf(pos);
      const parentKey = positionKey(pos);
      const uci = toUci(pos, move);
      const san = makeSan(pos, move);
      const mover = pos.turn;
      const after = pos.clone();
      after.play(move);
      const key = `${parentKey}|${uci}`;
      const existing = seen.get(key);
      const comment = commentOf(node.data);
      if (existing) {
        if (!existing.comment && comment) existing.comment = comment;
      } else {
        seen.set(key, {
          parentKey,
          fenBefore,
          uci,
          san,
          positionKey: positionKey(after),
          fenAfter: fenOf(after),
          mover,
          comment,
        });
      }
      for (const child of node.children) walk(after, child, ply + 1, `${path} ${san}`.trim());
    };
    for (const child of game.moves.children) walk(start.value.clone(), child, 1, '');
  });
  return { moves: [...seen.values()], errors };
}

type Indexed = Pick<RepertoireMove, 'parentKey' | 'positionKey' | 'san' | 'uci'>;

export function indexByParent<T extends Indexed>(moves: T[]): Map<string, T[]> {
  const byParent = new Map<string, T[]>();
  for (const m of moves) {
    const list = byParent.get(m.parentKey) ?? [];
    list.push(m);
    byParent.set(m.parentKey, list);
  }
  return byParent;
}

/** Shortest SAN line from the start position to `targetKey` through the repertoire, if any. */
export function lineTo<T extends Indexed>(
  moves: T[],
  targetKey: string,
  startKey: string,
): string[] | null {
  if (targetKey === startKey) return [];
  const byParent = indexByParent(moves);
  const prev = new Map<string, { from: string; san: string }>();
  const queue = [startKey];
  const visited = new Set(queue);
  while (queue.length) {
    const key = queue.shift()!;
    for (const m of byParent.get(key) ?? []) {
      if (visited.has(m.positionKey)) continue;
      visited.add(m.positionKey);
      prev.set(m.positionKey, { from: key, san: m.san });
      if (m.positionKey === targetKey) {
        const line: string[] = [];
        let k = targetKey;
        while (k !== startKey) {
          const p = prev.get(k)!;
          line.unshift(p.san);
          k = p.from;
        }
        return line;
      }
      queue.push(m.positionKey);
    }
  }
  return null;
}

/** Moves reachable from the start position (others are orphans and are dropped). */
export function reachable<T extends Indexed>(moves: T[], startKey: string): T[] {
  const byParent = indexByParent(moves);
  const seen = new Set<string>([startKey]);
  const out: T[] = [];
  const queue = [startKey];
  while (queue.length) {
    const key = queue.shift()!;
    for (const m of byParent.get(key) ?? []) {
      out.push(m);
      if (!seen.has(m.positionKey)) {
        seen.add(m.positionKey);
        queue.push(m.positionKey);
      }
    }
  }
  return out;
}

/** Positions after the player's own repertoire moves are not drilled; positions where they move are. */
export function drillPositions<T extends Indexed & { mover: Side }>(
  moves: T[],
  color: Side,
): string[] {
  return [...new Set(moves.filter((m) => m.mover === color).map((m) => m.parentKey))];
}

export type DeviationKind = 'you_deviated' | 'opponent_deviated' | 'end_of_book';

export interface GameVsRepertoire {
  /** Plies played inside the repertoire. */
  inBook: number;
  /** SAN of the moves played inside the repertoire. */
  bookLine: string[];
  deviation: {
    kind: DeviationKind;
    /** Ply of the move that left the repertoire (1-based). */
    ply: number;
    /** Position (key and FEN) where it happened. */
    positionKey: string;
    fen: string;
    played: string | null;
    expected: string[];
  } | null;
}

interface GamePosition {
  ply: number;
  fen: string;
  positionKey: string;
  moveSan: string | null;
  moveUci: string | null;
}

/**
 * Follow a game through the repertoire. `you_deviated`: the player chose a move other than the
 * prepared one(s). `opponent_deviated`: the opponent played something not prepared for, so the
 * next position was unfamiliar. `end_of_book`: the repertoire simply had no more moves.
 */
export function compareWithRepertoire<T extends Indexed>(
  positions: GamePosition[],
  moves: T[],
  color: Side,
): GameVsRepertoire {
  const byParent = indexByParent(moves);
  const bookLine: string[] = [];
  for (let i = 0; i + 1 < positions.length; i++) {
    const pos = positions[i]!;
    const next = positions[i + 1]!;
    const prepared = byParent.get(pos.positionKey) ?? [];
    if (prepared.length === 0) {
      return {
        inBook: bookLine.length,
        bookLine,
        deviation: bookLine.length
          ? {
              kind: 'end_of_book',
              ply: next.ply,
              positionKey: pos.positionKey,
              fen: pos.fen,
              played: next.moveSan,
              expected: [],
            }
          : null,
      };
    }
    if (prepared.some((m) => m.uci === next.moveUci)) {
      bookLine.push(next.moveSan ?? '');
      continue;
    }
    const mover: Side = pos.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    return {
      inBook: bookLine.length,
      bookLine,
      deviation: {
        kind: mover === color ? 'you_deviated' : 'opponent_deviated',
        ply: next.ply,
        positionKey: pos.positionKey,
        fen: pos.fen,
        played: next.moveSan,
        expected: prepared.map((m) => m.san),
      },
    };
  }
  return { inBook: bookLine.length, bookLine, deviation: null };
}
