import { createHash } from 'node:crypto';
import {
  gameIdentity,
  gameMeta,
  parseGames,
  pgnComments,
  type ParsedGame,
  type PlayerIdentity,
} from '@blindspot/chess-domain';
import { sql } from 'kysely';
import type { ImportResponse } from '@blindspot/api-contracts';
import type { DB } from '@blindspot/db';
import { insertGame } from './repository.js';

export const MAX_GAMES_PER_IMPORT = 2000;

const label = (h: Record<string, string>) =>
  `${h.White ?? '?'} vs ${h.Black ?? '?'}${h.Date ? ` (${h.Date})` : ''}`;

/** Parse, validate and store every game in a PGN text. Bad games are reported, not fatal. */
export async function importPgn(
  db: DB,
  userId: string,
  pgn: string,
  me: PlayerIdentity,
  source?: string,
): Promise<ImportResponse> {
  const parsed = parseGames(pgn);
  if (parsed.length === 0) {
    return {
      imported: 0,
      duplicates: 0,
      failed: 1,
      results: [{ index: 0, status: 'failed', label: 'PGN', error: 'No games found' }],
    };
  }
  if (parsed.length > MAX_GAMES_PER_IMPORT) {
    return {
      imported: 0,
      duplicates: 0,
      failed: parsed.length,
      results: [
        {
          index: 0,
          status: 'failed',
          label: 'PGN',
          error: `Too many games (max ${MAX_GAMES_PER_IMPORT} per import)`,
        },
      ],
    };
  }

  const out: ImportResponse = { imported: 0, duplicates: 0, failed: 0, results: [] };
  for (const r of parsed) {
    if (!r.ok) {
      out.failed++;
      out.results.push({
        index: r.index,
        status: 'failed',
        label: label(r.headers),
        error: r.error,
      });
      continue;
    }
    const g = r.game;
    const meta = gameMeta(g, me);
    const hash = createHash('sha256').update(gameIdentity(g)).digest('hex');
    const index = out.results.length;
    // A copy with the player's own notes (e.g. a chapter of their study) adds the notes to
    // the stored game, found by its identity or else by the same moves.
    const notes = Object.fromEntries(pgnComments(g.pgn));
    const hasNotes = Object.keys(notes).length > 0;
    const existing = hasNotes ? await sameGame(db, userId, hash, g) : null;
    if (existing) {
      out.duplicates++;
      const changed = await setNotes(db, existing, notes);
      out.results.push({
        index,
        status: changed ? 'annotated' : 'duplicate',
        gameId: existing,
        label: label(g.headers),
      });
      continue;
    }
    const id = await insertGame(
      db,
      {
        userId,
        pgn: g.pgn,
        headers: g.headers,
        hash,
        white: meta.white,
        black: meta.black,
        result: meta.result,
        source: source ?? meta.source,
        playedAt: meta.playedAt,
        eco: meta.eco,
        opening: meta.opening,
        timeControl: meta.timeControl,
        playerColor: meta.playerColor,
        startFen: g.startFen,
        plies: meta.plies,
        notes: hasNotes ? JSON.stringify(notes) : null,
      },
      g.positions,
    );
    if (id) {
      out.imported++;
      out.results.push({ index, status: 'imported', gameId: id, label: label(g.headers) });
    } else {
      out.duplicates++;
      out.results.push({ index, status: 'duplicate', label: label(g.headers) });
    }
  }
  return out;
}

/**
 * The stored game this one is a copy of: same identity (players, date, moves), or else the
 * exact same moves from the same start (a study chapter often has other headers).
 */
async function sameGame(db: DB, userId: string, hash: string, g: ParsedGame) {
  const byHash = await db
    .selectFrom('games')
    .select('id')
    .where('userId', '=', userId)
    .where('hash', '=', hash)
    .executeTakeFirst();
  if (byHash) return byHash.id;
  const moves = g.positions
    .slice(1)
    .map((p) => p.moveUci)
    .join(' ');
  const byMoves = await db
    .selectFrom('games')
    .select('id')
    .where('userId', '=', userId)
    .where('startFen', '=', g.startFen)
    .where('plies', '=', g.positions.length - 1)
    .where(
      (eb) =>
        eb
          .selectFrom('positions')
          .select(sql<string>`string_agg(move_uci, ' ' order by ply)`.as('moves'))
          .whereRef('positions.gameId', '=', 'games.id'),
      '=',
      moves,
    )
    .executeTakeFirst();
  return byMoves?.id ?? null;
}

/** Store the notes on a game, replacing older ones. Returns false when nothing changed. */
async function setNotes(db: DB, gameId: string, notes: Record<string, string>) {
  const row = await db
    .selectFrom('games')
    .select('notes')
    .where('id', '=', gameId)
    .executeTakeFirst();
  if (JSON.stringify(row?.notes ?? null) === JSON.stringify(notes)) return false;
  await db
    .updateTable('games')
    .set({ notes: JSON.stringify(notes) })
    .where('id', '=', gameId)
    .execute();
  return true;
}
