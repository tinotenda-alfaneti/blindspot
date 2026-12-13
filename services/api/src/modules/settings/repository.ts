import type { DB } from '../../db/database.js';
import type { UserSettings } from '../../db/schema.js';

export async function getSettings(db: DB, userId: string): Promise<UserSettings> {
  const row = await db
    .selectFrom('users')
    .select('settings')
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();
  return row.settings;
}

export async function saveSettings(
  db: DB,
  userId: string,
  patch: UserSettings,
): Promise<UserSettings> {
  const next = { ...(await getSettings(db, userId)), ...patch };
  await db
    .updateTable('users')
    .set({ settings: JSON.stringify(next) })
    .where('id', '=', userId)
    .execute();
  return next;
}
