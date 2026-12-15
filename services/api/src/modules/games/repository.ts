import type { AnalysisStatus, DB, GameRow, GamesTable, PositionsTable } from '@blindspot/db';
import type { ExpressionBuilder, Insertable } from 'kysely';
import type { Database } from '@blindspot/db';

export type GameWithStatus = GameRow & {
  analysisStatus: AnalysisStatus | null;
  firstMove: string | null;
};

/** Status of the game's most recent analysis. */
const latestStatus = (eb: ExpressionBuilder<Database, 'games'>) =>
  eb
    .selectFrom('analyses')
    .select('analyses.status')
    .whereRef('analyses.gameId', '=', 'games.id')
    .orderBy('analyses.createdAt', 'desc')
    .limit(1)
    .as('analysisStatus');

/** The game's first move in SAN (ply 1), e.g. "e4". */
const firstMove = (eb: ExpressionBuilder<Database, 'games'>) =>
  eb
    .selectFrom('positions')
    .select('positions.moveSan')
    .whereRef('positions.gameId', '=', 'games.id')
    .where('positions.ply', '=', 1)
    .limit(1)
    .as('firstMove');

export type NewGame = Omit<Insertable<GamesTable>, 'headers'> & { headers: Record<string, string> };
export type NewPosition = Omit<PositionsTable, 'gameId'>;

/** Insert a game and its positions atomically. Returns null if the game already exists. */
export async function insertGame(
  db: DB,
  game: NewGame,
  positions: NewPosition[],
): Promise<string | null> {
  return db.transaction().execute(async (trx) => {
    const row = await trx
      .insertInto('games')
      .values({ ...game, headers: JSON.stringify(game.headers) })
      .onConflict((oc) => oc.constraint('games_user_hash_unique').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!row) return null;
    // Insert in chunks to stay well below Postgres' parameter limit.
    for (let i = 0; i < positions.length; i += 500) {
      await trx
        .insertInto('positions')
        .values(positions.slice(i, i + 500).map((p) => ({ ...p, gameId: row.id })))
        .execute();
    }
    return row.id;
  });
}

export async function listGames(db: DB, userId: string, limit: number, offset: number) {
  const [games, count] = await Promise.all([
    db
      .selectFrom('games')
      .selectAll('games')
      .select(latestStatus)
      .select(firstMove)
      .where('userId', '=', userId)
      .orderBy('playedAt', (ob) => ob.desc().nullsLast())
      .orderBy('importedAt', 'desc')
      .limit(limit)
      .offset(offset)
      .execute(),
    db
      .selectFrom('games')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('userId', '=', userId)
      .executeTakeFirstOrThrow(),
  ]);
  return { games, total: Number(count.n) };
}

export async function getGame(
  db: DB,
  userId: string,
  id: string,
): Promise<GameWithStatus | undefined> {
  return db
    .selectFrom('games')
    .selectAll('games')
    .select(latestStatus)
    .select(firstMove)
    .where('userId', '=', userId)
    .where('id', '=', id)
    .executeTakeFirst();
}

export async function getPositions(db: DB, gameId: string) {
  return db
    .selectFrom('positions')
    .select(['ply', 'fen', 'moveUci', 'moveSan', 'clockMs'])
    .where('gameId', '=', gameId)
    .orderBy('ply')
    .execute();
}
