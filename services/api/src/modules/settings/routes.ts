import type { FastifyInstance } from 'fastify';
import { Settings, type TimeClass } from '@blindspot/api-contracts';
import { DEFAULT_TIME_CLASSES } from '@blindspot/chess-domain';
import type { DB } from '@blindspot/db';
import { LOCAL_USER_ID, type UserSettings } from '@blindspot/db';
import { validate } from '../../http.js';
import { getSettings, saveSettings } from './repository.js';
import { DEFAULT_NEW_PER_DAY } from '../training/queue.js';

const toDto = (s: UserSettings): Settings => ({
  lichessUsername: s.lichessUsername ?? '',
  chesscomUsername: s.chesscomUsername ?? '',
  analyseSynced: s.analyseSynced ?? false,
  timeClasses: (s.timeClasses as TimeClass[] | undefined) ?? DEFAULT_TIME_CLASSES,
  newPerDay: s.newPerDay ?? DEFAULT_NEW_PER_DAY,
});

export async function settingsRoutes(app: FastifyInstance, { db }: { db: DB }) {
  app.get('/settings', async () => toDto(await getSettings(db, LOCAL_USER_ID)));
  app.put('/settings', async (req) => {
    const body = validate(Settings, req.body);
    return toDto(await saveSettings(db, LOCAL_USER_ID, body));
  });
}
