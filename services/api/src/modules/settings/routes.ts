import type { FastifyInstance } from 'fastify';
import { Settings } from '@chesslab/api-contracts';
import type { DB } from '@chesslab/db';
import { LOCAL_USER_ID, type UserSettings } from '@chesslab/db';
import { validate } from '../../http.js';
import { getSettings, saveSettings } from './repository.js';

const toDto = (s: UserSettings): Settings => ({
  lichessUsername: s.lichessUsername ?? '',
  chesscomUsername: s.chesscomUsername ?? '',
  analyseSynced: s.analyseSynced ?? false,
});

export async function settingsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/settings', async () => toDto(await getSettings(db, LOCAL_USER_ID)));
  app.put('/settings', async (req) => {
    const body = validate(Settings, req.body);
    return toDto(await saveSettings(db, LOCAL_USER_ID, body));
  });
}
