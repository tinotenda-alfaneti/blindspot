import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { createDb, migrateToLatest } from '@chesslab/db';
import { buildApp } from '../src/app.js';
import { loadLessons } from '../src/modules/academy/content.js';

const url = process.env.TEST_DATABASE_URL;
const dir = fileURLToPath(new URL('../../../content/academy', import.meta.url));

describe.skipIf(!url)('academy API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    await migrateToLatest(db as never);
    app = await buildApp({ db, lessons: (await loadLessons(dir)).lessons });
  });
  beforeEach(() => sql`truncate academy_progress`.execute(db));
  afterAll(() => db.destroy());

  const check = (section: string, index: number, moves: string[]) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/academy/tactics-basics/check',
      payload: { section, index, moves },
    });

  it('lists lessons in order and serves one without solutions', async () => {
    const list = (await app.inject('/api/v1/academy')).json();
    expect(list.lessons[0]).toMatchObject({ id: 'opening-principles', progress: null });
    const lesson = (await app.inject('/api/v1/academy/tactics-basics')).json();
    expect(lesson.exercises[0]).toEqual({
      fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
      prompt: 'White to move. Find the knight fork.',
      goal: 'win_material',
      moves: 2,
    });
    expect(JSON.stringify(lesson)).not.toContain('b5c7');
    expect((await app.inject('/api/v1/academy/nope')).statusCode).toBe(404);
  });

  it('checks moves step by step and reveals the solution at the end', async () => {
    expect((await check('exercises', 0, ['b5c7'])).json()).toEqual({
      status: 'continue',
      reply: { uci: 'e8d7', san: 'Kd7' },
      explanation: null,
      solutionSan: null,
    });
    const solved = (await check('exercises', 0, ['b5c7', 'c7a8'])).json();
    expect(solved).toMatchObject({ status: 'solved', solutionSan: ['Nc7+', 'Kd7', 'Nxa8'] });
    // A wrong move reveals nothing; the solution only comes on request.
    expect((await check('exercises', 0, ['b5d6'])).json()).toEqual({
      status: 'wrong',
      reply: null,
      explanation: null,
      solutionSan: null,
    });
    const revealed = await app.inject({
      method: 'POST',
      url: '/api/v1/academy/tactics-basics/check',
      payload: { section: 'exercises', index: 0, moves: [], reveal: true },
    });
    expect(revealed.json()).toMatchObject({
      status: 'revealed',
      solutionSan: ['Nc7+', 'Kd7', 'Nxa8'],
    });
    expect((await check('exercises', 0, ['b5b6'])).statusCode).toBe(400);
    expect((await check('exercises', 99, ['b5c7'])).statusCode).toBe(404);
  });

  it('records progress and keeps the best mastery result', async () => {
    const save = (masteryCorrect: number) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/academy/tactics-basics/progress',
        payload: { exercisesDone: 4, masteryCorrect, masteryTotal: 2 },
      });
    expect((await save(1)).json()).toMatchObject({ masteryCorrect: 1, completedAt: null });
    const passed = (await save(2)).json();
    expect(passed.completedAt).toBeTruthy();
    expect((await save(0)).json()).toMatchObject({ masteryCorrect: 2 });
    expect((await save(0)).json().completedAt).toBe(passed.completedAt);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/academy/tactics-basics/progress',
      payload: { exercisesDone: 1, masteryCorrect: 3, masteryTotal: 3 },
    });
    expect(bad.statusCode).toBe(400);
  });
});
