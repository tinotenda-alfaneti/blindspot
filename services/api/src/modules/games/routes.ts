import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ImportRequest,
  type GameDetail,
  type GameList,
  type GameSummary,
} from '@blindspot/api-contracts';
import { DEFAULT_TIME_CLASSES } from '@blindspot/chess-domain';
import type { DB } from '@blindspot/db';
import { LOCAL_USER_ID } from '@blindspot/db';
import { notFound, validate } from '../../http.js';
import { getSettings } from '../settings/repository.js';
import { getGame, getPositions, listGames, type GameWithStatus } from './repository.js';
import { importPgn } from './service.js';
import { worthAnalysing } from '../analysis/service.js';

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
const IdParams = z.object({ id: z.guid('Invalid game id') });

export function toSummary(g: GameWithStatus): GameSummary {
  return {
    id: g.id,
    white: g.white,
    black: g.black,
    result: g.result,
    source: g.source,
    playedAt: g.playedAt?.toISOString() ?? null,
    importedAt: g.importedAt.toISOString(),
    eco: g.eco,
    opening: g.opening,
    timeControl: g.timeControl,
    playerColor: g.playerColor,
    plies: g.plies,
    firstMove: g.firstMove,
    analysisStatus: g.analysisStatus,
  };
}

export async function gamesRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.post('/games/import', async (req, reply) => {
    const { pgn } = validate(ImportRequest, req.body);
    const settings = await getSettings(db, LOCAL_USER_ID);
    const result = await importPgn(db, LOCAL_USER_ID, pgn, settings);
    const added = result.results.flatMap((r) =>
      r.status === 'imported' && r.gameId ? [r.gameId] : [],
    );
    const toAnalyse = await worthAnalysing(
      db,
      LOCAL_USER_ID,
      added,
      settings.timeClasses ?? DEFAULT_TIME_CLASSES,
    );
    reply.code(result.imported > 0 ? 201 : 200);
    return { ...result, toAnalyse };
  });

  app.get('/games', async (req): Promise<GameList> => {
    const { limit, offset } = validate(ListQuery, req.query);
    const { games, total } = await listGames(db, LOCAL_USER_ID, limit, offset);
    return { games: games.map(toSummary), total };
  });

  app.get('/games/:id', async (req): Promise<GameDetail> => {
    const { id } = validate(IdParams, req.params);
    const game = await getGame(db, LOCAL_USER_ID, id);
    if (!game) throw notFound('Game');
    return {
      ...toSummary(game),
      pgn: game.pgn,
      headers: game.headers,
      positions: await getPositions(db, id),
    };
  });
}
