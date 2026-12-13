import type { RepertoireMove, Side } from '@chesslab/chess-domain';
import type { DB } from '@chesslab/db';

const CHUNK = 500;

export async function listMoves(db: DB, userId: string, color: Side) {
  return db
    .selectFrom('repertoireMoves')
    .select([
      'id',
      'color',
      'parentKey',
      'fenBefore',
      'moveUci as uci',
      'moveSan as san',
      'positionKey',
      'fenAfter',
      'mover',
      'comment',
    ])
    .where('userId', '=', userId)
    .where('color', '=', color)
    .orderBy('createdAt')
    .orderBy('moveSan')
    .execute();
}
export type StoredRepertoireMove = Awaited<ReturnType<typeof listMoves>>[number];

/** Insert moves (existing ones are kept as they are) and drill cards for the player's moves. */
export async function insertMoves(
  db: DB,
  userId: string,
  color: Side,
  moves: RepertoireMove[],
): Promise<number> {
  let added = 0;
  await db.transaction().execute(async (trx) => {
    for (let i = 0; i < moves.length; i += CHUNK) {
      const chunk = moves.slice(i, i + CHUNK);
      const rows = await trx
        .insertInto('repertoireMoves')
        .values(
          chunk.map((m) => ({
            userId,
            color,
            parentKey: m.parentKey,
            fenBefore: m.fenBefore,
            moveUci: m.uci,
            moveSan: m.san,
            positionKey: m.positionKey,
            fenAfter: m.fenAfter,
            mover: m.mover,
            comment: m.comment,
          })),
        )
        .onConflict((oc) => oc.columns(['userId', 'color', 'parentKey', 'moveUci']).doNothing())
        .returning('id')
        .execute();
      added += rows.length;

      const own = chunk.filter((m) => m.mover === color);
      if (own.length) {
        const cards = new Map(own.map((m) => [m.parentKey, m.fenBefore]));
        await trx
          .insertInto('repertoireCards')
          .values([...cards].map(([positionKey, fen]) => ({ userId, color, positionKey, fen })))
          .onConflict((oc) => oc.columns(['userId', 'color', 'positionKey']).doNothing())
          .execute();
      }
    }
  });
  return added;
}

export async function deleteMoves(db: DB, userId: string, ids: string[]) {
  if (ids.length === 0) return;
  await db
    .deleteFrom('repertoireMoves')
    .where('userId', '=', userId)
    .where('id', 'in', ids)
    .execute();
}

/** Remove drill cards for positions that no longer have a prepared move. */
export async function pruneCards(db: DB, userId: string, color: Side, keep: string[]) {
  let q = db.deleteFrom('repertoireCards').where('userId', '=', userId).where('color', '=', color);
  if (keep.length) q = q.where('positionKey', 'not in', keep);
  await q.execute();
}

export async function nextCard(db: DB, userId: string, color: Side | undefined, now: Date) {
  let q = db
    .selectFrom('repertoireCards')
    .selectAll()
    .where('userId', '=', userId)
    .where('dueAt', '<=', now);
  if (color) q = q.where('color', '=', color);
  return q.orderBy('dueAt').orderBy('reps').limit(1).executeTakeFirst();
}

export async function cardStats(db: DB, userId: string, color: Side | undefined, now: Date) {
  let q = db
    .selectFrom('repertoireCards')
    .select((eb) => [
      eb.fn.countAll<string>().filterWhere('dueAt', '<=', now).as('due'),
      eb.fn.min('dueAt').filterWhere('dueAt', '>', now).as('nextDueAt'),
    ])
    .where('userId', '=', userId);
  if (color) q = q.where('color', '=', color);
  const row = await q.executeTakeFirstOrThrow();
  return {
    dueCount: Number(row.due),
    nextDueAt: row.nextDueAt ? new Date(row.nextDueAt as unknown as string) : null,
  };
}

export async function getCard(db: DB, userId: string, color: Side, positionKey: string) {
  return db
    .selectFrom('repertoireCards')
    .selectAll()
    .where('userId', '=', userId)
    .where('color', '=', color)
    .where('positionKey', '=', positionKey)
    .executeTakeFirst();
}

/** The player's games with this colour and their opening positions (first `plies` plies). */
export async function gamesWithOpenings(db: DB, userId: string, color: Side, plies: number) {
  const games = await db
    .selectFrom('games')
    .select(['id', 'white', 'black', 'result', 'playedAt', 'importedAt'])
    .where('userId', '=', userId)
    .where('playerColor', '=', color)
    .orderBy('playedAt', 'desc')
    .execute();
  if (games.length === 0) return [];
  const positions = await db
    .selectFrom('positions')
    .select(['gameId', 'ply', 'fen', 'positionKey', 'moveUci', 'moveSan'])
    .where(
      'gameId',
      'in',
      games.map((g) => g.id),
    )
    .where('ply', '<=', plies)
    .orderBy('gameId')
    .orderBy('ply')
    .execute();
  const byGame = new Map<string, typeof positions>();
  for (const p of positions) {
    const list = byGame.get(p.gameId) ?? [];
    list.push(p);
    byGame.set(p.gameId, list);
  }
  return games.map((g) => ({ ...g, positions: byGame.get(g.id) ?? [] }));
}
