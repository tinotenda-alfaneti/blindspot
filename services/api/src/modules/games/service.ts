import { createHash } from 'node:crypto';
import { gameIdentity, gameMeta, parseGames, type PlayerIdentity } from '@chesslab/chess-domain';
import type { ImportResponse } from '@chesslab/api-contracts';
import type { DB } from '../../db/database.js';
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
      },
      g.positions,
    );
    const index = out.results.length;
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
