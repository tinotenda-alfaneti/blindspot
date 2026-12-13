import type { FastifyInstance } from 'fastify';
import { Settings } from '@chesslab/api-contracts';
import type { DB } from '../../db/database.js';
import { LOCAL_USER_ID } from '../../db/schema.js';
import { validate } from '../../http.js';
import { getSettings, saveSettings } from './repository.js';

const toDto = (s: { lichessUsername?: string; chesscomUsername?: string }): Settings => ({
  lichessUsername: s.lichessUsername ?? '',
  chesscomUsername: s.chesscomUsername ?? '',
});

export async function settingsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/settings', async () => toDto(await getSettings(db, LOCAL_USER_ID)));
  app.put('/settings', async (req) => {
    const body = validate(Settings, req.body);
    return toDto(await saveSettings(db, LOCAL_USER_ID, body));
  });
}
