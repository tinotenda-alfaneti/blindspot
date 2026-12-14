import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { checkSteps, sanLine } from '@chesslab/chess-domain';
import {
  CheckRequest,
  ProgressRequest,
  type CheckResponse,
  type LessonDto,
  type LessonFile,
  type LessonList,
  type LessonProgress,
} from '@chesslab/api-contracts';
import { LOCAL_USER_ID, type DB } from '@chesslab/db';
import { HttpError, notFound, validate } from '../../http.js';

const IdParams = z.object({ id: z.string().max(100) });

type Row = {
  lessonId: string;
  version: number;
  exercisesDone: number;
  masteryCorrect: number;
  masteryTotal: number;
  completedAt: Date | null;
};
const toProgress = (r: Row | undefined): LessonProgress | null =>
  r
    ? {
        version: r.version,
        exercisesDone: r.exercisesDone,
        masteryCorrect: r.masteryCorrect,
        masteryTotal: r.masteryTotal,
        completedAt: r.completedAt?.toISOString() ?? null,
      }
    : null;

const taskDto = (t: LessonFile['exercises'][number]) => ({
  fen: t.fen,
  prompt: t.prompt,
  goal: t.goal,
  moves: (t.solution.length + 1) / 2,
});

export async function academyRoutes(
  app: FastifyInstance,
  { db, lessons }: { db: DB; lessons: LessonFile[] },
) {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const progressRows = () =>
    db.selectFrom('academyProgress').selectAll().where('userId', '=', LOCAL_USER_ID).execute();

  app.get('/academy', async (): Promise<LessonList> => {
    const rows = new Map((await progressRows()).map((r) => [r.lessonId, r]));
    return {
      lessons: lessons.map((l) => ({
        id: l.id,
        title: l.title,
        topic: l.topic,
        level: l.level,
        objective: l.objective,
        exercises: l.exercises.length,
        mastery: l.mastery.length,
        progress: toProgress(rows.get(l.id)),
      })),
    };
  });

  app.get('/academy/:id', async (req): Promise<LessonDto> => {
    const { id } = validate(IdParams, req.params);
    const l = byId.get(id);
    if (!l) throw notFound('Lesson');
    const row = (await progressRows()).find((r) => r.lessonId === id);
    return {
      ...l,
      exercises: l.exercises.map(taskDto),
      mastery: l.mastery.map(taskDto),
      progress: toProgress(row),
    };
  });

  /** Grade the learner's moves for one task; the solution is revealed only once it is over. */
  app.post('/academy/:id/check', async (req): Promise<CheckResponse> => {
    const { id } = validate(IdParams, req.params);
    const body = validate(CheckRequest, req.body);
    const task = byId.get(id)?.[body.section][body.index];
    if (!task) throw notFound('Task');
    const solution = () => sanLine(task.fen, task.solution, task.solution.length);
    if (body.reveal)
      return {
        status: 'revealed',
        reply: null,
        explanation: task.explanation,
        solutionSan: solution(),
      };
    if (body.moves.length === 0)
      throw new HttpError(400, 'NO_MOVE', 'Play a move or ask for the solution');
    const r = checkSteps(task, body.moves);
    if (!r) throw new HttpError(400, 'ILLEGAL_MOVE', 'That move is not legal in this position');
    // A wrong move reveals nothing: the learner can try again or ask for the solution.
    const solved = r.status === 'solved';
    return {
      status: r.status,
      reply: r.status === 'continue' ? r.reply : null,
      explanation: solved ? task.explanation : null,
      solutionSan: solved ? solution() : null,
    };
  });

  /** Record a finished run through the lesson; the best mastery score is kept. */
  app.post('/academy/:id/progress', async (req): Promise<LessonProgress> => {
    const { id } = validate(IdParams, req.params);
    const body = validate(ProgressRequest, req.body);
    const l = byId.get(id);
    if (!l) throw notFound('Lesson');
    if (body.masteryTotal !== l.mastery.length || body.masteryCorrect > body.masteryTotal) {
      throw new HttpError(400, 'VALIDATION', 'Mastery counts do not match the lesson');
    }
    const passed = body.masteryCorrect === body.masteryTotal;
    const prev = (await progressRows()).find((r) => r.lessonId === id);
    const sameVersion = prev?.version === l.version;
    const keepPrev = sameVersion && prev && prev.masteryCorrect > body.masteryCorrect;
    const row = await db
      .insertInto('academyProgress')
      .values({
        userId: LOCAL_USER_ID,
        lessonId: id,
        version: l.version,
        exercisesDone: Math.min(body.exercisesDone, l.exercises.length),
        masteryCorrect: keepPrev ? prev.masteryCorrect : body.masteryCorrect,
        masteryTotal: l.mastery.length,
        completedAt: passed ? new Date() : sameVersion ? (prev?.completedAt ?? null) : null,
      })
      .onConflict((oc) =>
        oc.columns(['userId', 'lessonId']).doUpdateSet((eb) => ({
          version: eb.ref('excluded.version'),
          exercisesDone: eb.ref('excluded.exercisesDone'),
          masteryCorrect: eb.ref('excluded.masteryCorrect'),
          masteryTotal: eb.ref('excluded.masteryTotal'),
          completedAt: eb.ref('excluded.completedAt'),
          updatedAt: new Date(),
        })),
      )
      .returningAll()
      .executeTakeFirstOrThrow();
    return toProgress(row)!;
  });
}
