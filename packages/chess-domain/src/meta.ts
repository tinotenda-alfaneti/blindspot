import type { ParsedGame } from './pgn.js';
import type { Side } from './position.js';

export type GameSource = 'lichess' | 'chesscom' | 'other';

export interface PlayerIdentity {
  lichessUsername?: string;
  chesscomUsername?: string;
}

export interface GameMeta {
  white: string;
  black: string;
  result: string;
  source: GameSource;
  playedAt: Date | null;
  eco: string | null;
  opening: string | null;
  timeControl: string | null;
  playerColor: Side | null;
  plies: number;
}

const clean = (v: string | undefined): string | null => {
  const t = v?.trim();
  return t && t !== '?' && t !== '-' ? t : null;
};

export function detectSource(headers: Record<string, string>): GameSource {
  const site = `${headers.Site ?? ''} ${headers.Link ?? ''}`.toLowerCase();
  if (site.includes('lichess.org')) return 'lichess';
  if (site.includes('chess.com')) return 'chesscom';
  return 'other';
}

/** PGN date ("2024.03.05", optional "12:34:56" time, UTC when given) → Date. */
export function parsePlayedAt(headers: Record<string, string>): Date | null {
  const date = clean(headers.UTCDate) ?? clean(headers.Date);
  const m = date?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const time = (clean(headers.UTCTime) ?? clean(headers.StartTime))?.match(
    /^(\d{2}):(\d{2}):(\d{2})$/,
  );
  const d = new Date(
    Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(time?.[1] ?? 0),
      Number(time?.[2] ?? 0),
      Number(time?.[3] ?? 0),
    ),
  );
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Opening name from the Opening header (Lichess) or the ECOUrl slug (Chess.com). */
export function openingName(headers: Record<string, string>): string | null {
  const name = clean(headers.Opening);
  if (name) return name;
  const slug = clean(headers.ECOUrl)?.split('/openings/')[1];
  if (!slug) return null;
  return (
    decodeURIComponent(slug)
      .replace(/-/g, ' ')
      .replace(/\s+\d.*$/, '')
      .trim() || null
  );
}

/** Which side the user played, matched case-insensitively against their usernames. */
export function detectPlayerColor(
  headers: Record<string, string>,
  me: PlayerIdentity,
): Side | null {
  const names = [me.lichessUsername, me.chesscomUsername]
    .map((n) => n?.trim().toLowerCase())
    .filter((n): n is string => !!n);
  const white = headers.White?.trim().toLowerCase();
  const black = headers.Black?.trim().toLowerCase();
  if (white && names.includes(white)) return 'white';
  if (black && names.includes(black)) return 'black';
  return null;
}

export function gameMeta(game: ParsedGame, me: PlayerIdentity): GameMeta {
  const h = game.headers;
  return {
    white: clean(h.White) ?? 'Unknown',
    black: clean(h.Black) ?? 'Unknown',
    result: ['1-0', '0-1', '1/2-1/2'].includes(h.Result ?? '') ? h.Result! : '*',
    source: detectSource(h),
    playedAt: parsePlayedAt(h),
    eco: clean(h.ECO),
    opening: openingName(h),
    timeControl: clean(h.TimeControl),
    playerColor: detectPlayerColor(h, me),
    plies: game.positions.length - 1,
  };
}

/**
 * Stable identity string for duplicate detection: the same game imported twice
 * (e.g. once from a file and once via sync) has the same players, date, start and moves.
 */
export function gameIdentity(game: ParsedGame): string {
  const h = game.headers;
  const moves = game.positions
    .slice(1)
    .map((p) => p.moveUci)
    .join(' ');
  return [
    h.White,
    h.Black,
    h.UTCDate ?? h.Date,
    h.UTCTime ?? h.StartTime ?? '',
    game.startFen,
    moves,
  ]
    .map((v) => (v ?? '').trim().toLowerCase())
    .join('|');
}

/**
 * How a game is named everywhere in the app: "Me vs Black - ddmmyy" or
 * "White vs Me - ddmmyy" (full names when the player's side is unknown). The date is
 * the UTC day it was played, left off when unknown.
 */
export function gameName(
  white: string,
  black: string,
  date: Date | string | null | undefined,
  playerColor?: 'white' | 'black' | null,
): string {
  const w = playerColor === 'white' ? 'Me' : white;
  const b = playerColor === 'black' ? 'Me' : black;
  const d = date ? new Date(date) : null;
  if (!d || Number.isNaN(d.getTime())) return `${w} vs ${b}`;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${w} vs ${b} - ${two(d.getUTCDate())}${two(d.getUTCMonth() + 1)}${two(d.getUTCFullYear() % 100)}`;
}

/** The player's rating in a game, from the WhiteElo / BlackElo headers. */
export function playerRating(
  headers: Record<string, string>,
  color: 'white' | 'black' | null | undefined,
): number | null {
  if (!color) return null;
  const v = Number.parseInt(headers[color === 'white' ? 'WhiteElo' : 'BlackElo'] ?? '', 10);
  return Number.isFinite(v) && v > 0 ? v : null;
}
