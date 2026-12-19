import type { FastifyInstance } from 'fastify';
import { compareMarks, gameNotes } from '@blindspot/chess-domain';
import { SaveSelfReviewRequest, type SelfReviewResponse } from '@blindspot/api-contracts';
import { LOCAL_USER_ID, type DB } from '@blindspot/db';
import { notFound, validate } from '../../http.js';
import { gameCoachData } from './data.js';

export async function reviewRoutes(app: FastifyInstance, { db }: { db: DB }) {
  const userId = LOCAL_USER_ID;

  const load = async (gameId: string): Promise<SelfReviewResponse> => {
    const [data, row] = await Promise.all([
      gameCoachData(db, userId, gameId),
      db.selectFrom('selfReviews').selectAll().where('gameId', '=', gameId).executeTakeFirst(),
    ]);
    if (!data) throw notFound('Game');
    const marks = row?.marks ?? [];
    const submitted = !!row?.submittedAt;
    const showEngine = submitted && data.analysed;
    return {
      gameId,
      marks,
      submittedAt: row?.submittedAt ? new Date(row.submittedAt).toISOString() : null,
      pgnNotes: Object.entries(gameNotes(data.notes, data.pgn)).map(([ply, note]) => ({
        ply: Number(ply),
        note,
      })),
      analysed: data.analysed,
      comparison: showEngine
        ? compareMarks(
            data.critical,
            marks.map((m) => m.ply),
          )
        : null,
      moveTimes: data.moveTimes,
      timeUse: showEngine ? data.timeUse : null,
    };
  };

  app.get('/games/:id/review', async (req) => load((req.params as { id: string }).id));

  const save = async (gameId: string, marks: SelfReviewResponse['marks'], submit: boolean) => {
    const game = await db
      .selectFrom('games')
      .select('id')
      .where('id', '=', gameId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!game) throw notFound('Game');
    const sorted = [...marks].sort((a, b) => a.ply - b.ply);
    const now = new Date();
    await db
      .insertInto('selfReviews')
      .values({
        gameId,
        userId,
        marks: JSON.stringify(sorted),
        submittedAt: submit ? now : null,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.column('gameId').doUpdateSet({
          marks: JSON.stringify(sorted),
          updatedAt: now,
          ...(submit ? { submittedAt: now } : {}),
        }),
      )
      .execute();
    return load(gameId);
  };

  app.put('/games/:id/review', async (req) =>
    save((req.params as { id: string }).id, validate(SaveSelfReviewRequest, req.body).marks, false),
  );
  app.post('/games/:id/review/submit', async (req) =>
    save((req.params as { id: string }).id, validate(SaveSelfReviewRequest, req.body).marks, true),
  );
}
