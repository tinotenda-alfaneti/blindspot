import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SyncSource, type SyncResponse, type SyncStatus } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type DB } from '@blindspot/db';
import { validate } from '../../http.js';
import { getSettings } from '../settings/repository.js';
import { syncGames, syncStatus, type SyncDeps } from './service.js';

const SourceParams = z.object({ source: SyncSource });

export async function syncRoutes(app: FastifyInstance, { db, ...deps }: SyncDeps & { db: DB }) {
  app.get('/sync/status', async (): Promise<SyncStatus> =>
    syncStatus(await getSettings(db, LOCAL_USER_ID)),
  );

  /** Manual only: called when the user presses "Sync". There is no scheduled sync. */
  app.post('/sync/:source', async (req): Promise<SyncResponse> => {
    const { source } = validate(SourceParams, req.params);
    return syncGames(db, LOCAL_USER_ID, source, deps);
  });
}
