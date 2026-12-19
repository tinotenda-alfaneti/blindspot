import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKey, type Side } from './position.js';

/**
 * Opening theory from a list of named lines (Lichess' chess-openings data:
 * "eco<TAB>name<TAB>1. e4 e5 2. Nf3 ..."). Every position along every line is
 * "book", so transpositions count too. The data itself is loaded by the caller.
 */
export interface OpeningBook {
  /** Position keys (see positionKey) of every position on a named line. */
  positions: Set<string>;
  /** The name of the line that ends at a position (the first one listed, when several do). */
  names: Map<string, string>;
}

export function buildOpeningBook(tsv: string): OpeningBook {
  const positions = new Set<string>([positionKey(Chess.default())]);
  const names = new Map<string, string>();
  for (const row of tsv.split('\n')) {
    const [eco, name, pgn] = row.split('\t');
    if (!name || !pgn || eco === 'eco') continue;
    const pos = Chess.default();
    const keys: string[] = [];
    let ok = true;
    for (const token of pgn.trim().split(/\s+/)) {
      if (/^\d+\.+$/.test(token)) continue;
      const move = parseSan(pos, token);
      if (!move) {
        ok = false;
        break;
      }
      pos.play(move);
      keys.push(positionKey(pos));
    }
    if (!ok || keys.length === 0) continue;
    for (const k of keys) positions.add(k);
    if (!names.has(keys.at(-1)!)) names.set(keys.at(-1)!, name);
  }
  return { positions, names };
}

export interface BookResult {
  /** The player's moves that stayed in the book. */
  playerMoves: number;
  /** Ply of the first move that left the book (null: the game never left it). */
  leftPly: number | null;
  /** Who played that move. */
  leftBy: Side | null;
  /** The deepest named line the game reached. */
  variation: string | null;
}

/**
 * Follow a game through the book. `keys[p]` is the position key after ply p (0 = start).
 * Null when the game didn't start from the standard position.
 */
export function followBook(book: OpeningBook, keys: string[], player: Side): BookResult | null {
  if (keys[0] !== positionKey(Chess.default())) return null;
  const out: BookResult = { playerMoves: 0, leftPly: null, leftBy: null, variation: null };
  for (let p = 1; p < keys.length; p++) {
    const mover: Side = p % 2 === 1 ? 'white' : 'black';
    if (!book.positions.has(keys[p]!)) {
      out.leftPly = p;
      out.leftBy = mover;
      break;
    }
    if (mover === player) out.playerMoves++;
    out.variation = book.names.get(keys[p]!) ?? out.variation;
  }
  return out;
}
