import { Readable } from 'node:stream';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createDb, migrateToLatest } from '@chesslab/db';
import type { SearchResult } from '@chesslab/engine';
import { buildApp } from '../src/app.js';
import { importPuzzles, openPuzzleFile } from '../src/modules/puzzles/import.js';

const url = process.env.TEST_DATABASE_URL;

const SAMPLE =
  '00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game';
// Easier copies (for a Woodpecker set below the starting rating of 1000).
const EASY = Array.from({ length: 12 }, (_, i) =>
  SAMPLE.replace('00sHx', `easy${i}`).replace(',1760,', ',800,').replace(',83,72,', ',95,900,'),
);

describe.skipIf(!url)('coach API (postgres)', () => {
  const db = createDb(url ?? '');
  let app: Awaited<ReturnType<typeof buildApp>>;
  const played: string[] = [];
  const player = {
    play: async (fen: string): Promise<SearchResult> => {
      played.push(fen);
      return {
        lines: [
          {
            depth: 20,
            multipv: 1,
            score: { kind: 'cp', value: -900 },
            bound: null,
            nodes: 1,
            pv: ['d5e4'],
          },
        ],
        bestmove: 'd5e4',
        depth: 20,
        nodes: 1,
        timedOut: false,
      };
    },
  };

  beforeEach(async () => {
    await migrateToLatest(db as never);
    await sql`truncate games, puzzles, puzzle_attempts, puzzle_reviews, woodpecker_sets, playouts, activity_log, guess_games cascade`.execute(
      db,
    );
    await sql`update users set settings = settings - 'plan'`.execute(db);
    app = await buildApp({ db, player });
    played.length = 0;
  });
  afterAll(() => db.destroy());

  const post = (u: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/v1${u}`, payload });
  const get = (u: string) => app.inject(`/api/v1${u}`);

  it('imports puzzles and solves one step by step', async () => {
    expect((await get('/puzzles/next?mode=mixed')).json().puzzle).toBeNull();
    const r = await importPuzzles(
      db,
      Readable.from(['PuzzleId,FEN\n', SAMPLE, '\n', ...EASY.map((l) => `${l}\n`)]),
      {
        minPlays: 0,
        minPopularity: 0,
        minRating: 0,
        maxRating: 3000,
      },
    );
    expect(r.kept).toBe(13);

    const status = (await get('/puzzles')).json();
    expect(status).toMatchObject({ installed: 13, rating: 1000, attempts: 0 });

    const next = (await get('/puzzles/next?mode=mixed')).json();
    expect(next.puzzle.playerMoves).toBe(2);
    expect(JSON.stringify(next)).not.toContain('f7f8');

    expect((await post('/puzzles/00sHx/check', { moves: ['a2e6'] })).json()).toEqual({
      status: 'continue',
      reply: { uci: 'd7d8', san: 'Kd8' },
    });
    expect((await post('/puzzles/00sHx/check', { moves: ['a2e6', 'f7f8'] })).json().status).toBe(
      'solved',
    );
    expect((await get('/puzzles/00sHx/hint?done=0')).json()).toEqual({ square: 'a2' });

    const a = (
      await post('/puzzles/attempts', {
        puzzleId: '00sHx',
        mode: 'mixed',
        setId: null,
        solved: false,
        timeMs: 30_000,
      })
    ).json();
    expect(a.solutionSan).toEqual(['Be6+', 'Kd8', 'Qf8#']);
    // Missing a puzzle rated far above you costs almost nothing.
    expect(a).toMatchObject({ ratingBefore: 1000, ratingAfter: 1000, puzzleRating: 1760 });
    expect(a.nextReviewDays).toBe(1);
    expect((await get('/puzzles')).json()).toMatchObject({ attempts: 1, recentRate: 0 });
  });

  it('reads the compressed database file as downloaded', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'puzzles-')), 'lichess_db_puzzle.csv.zst');
    writeFileSync(
      file,
      zstdCompressSync(Buffer.from(['PuzzleId,FEN,Moves', SAMPLE, ...EASY].join('\n'))),
    );
    const r = await importPuzzles(db, openPuzzleFile(file));
    // Defaults drop the sample (72 plays) and keep the well-played easy copies.
    expect(r).toEqual({ read: 13, kept: 12 });
  });

  it('builds a Woodpecker set and walks it in order', async () => {
    await importPuzzles(db, Readable.from(EASY.map((l) => `${l}\n`)), {
      minPlays: 0,
      minPopularity: 0,
      minRating: 0,
      maxRating: 3000,
    });
    const set = (await post('/puzzles/woodpecker', { size: 20 })).json();
    expect(set.size).toBe(12);
    const first = (await get(`/puzzles/next?mode=woodpecker&setId=${set.id}`)).json().puzzle;
    expect(first).toMatchObject({ mode: 'woodpecker', cycle: 1, index: 1, setSize: 12 });
    await post('/puzzles/attempts', {
      puzzleId: first.id,
      mode: 'woodpecker',
      setId: set.id,
      solved: true,
      timeMs: 9000,
    });
    const second = (await get(`/puzzles/next?mode=woodpecker&setId=${set.id}`)).json().puzzle;
    expect(second.index).toBe(2);
    const s = (await get('/puzzles')).json();
    expect(s.rating).toBe(1000);
    expect(s.sets[0].cycles[0]).toMatchObject({ cycle: 1, done: 1, solved: 1, finishedAt: null });
  });

  it('plays the engine reply in a drill and records the result', async () => {
    const list = (await get('/playouts')).json();
    const drill = list.drills.find((d: { id: string }) => d.id === 'kq-k');
    expect(drill).toMatchObject({ goal: 'mate', tries: 0 });
    const r = (
      await post('/playouts/move', {
        startFen: drill.fen,
        moves: ['c1c3'],
        goal: 'mate',
        side: 'white',
        moveLimit: 30,
        level: 'max',
      })
    ).json();
    expect(r.reply).toEqual({ uci: 'd5e4', san: 'Ke4' });
    expect(r.playerWin).toBeGreaterThan(90);
    expect(r.verdict.status).toBe('continue');
    expect(
      (
        await post('/playouts/move', {
          startFen: drill.fen,
          moves: ['c1c9'],
          goal: 'mate',
          side: 'white',
          moveLimit: 30,
          level: 'max',
        })
      ).statusCode,
    ).toBe(400);
    await post('/playouts', {
      kind: 'endgame',
      ref: 'kq-k',
      startFen: drill.fen,
      side: 'white',
      goal: 'mate',
      level: 'max',
      moves: ['c1c3', 'd5e4'],
      result: 'fail',
      reason: 'Gave up.',
    });
    const after = (await get('/playouts')).json();
    expect(after.drills.find((d: { id: string }) => d.id === 'kq-k')).toMatchObject({
      tries: 1,
      successes: 0,
    });
  });

  it('keeps study notes, saves a self-review and counts it in the plan', async () => {
    const plain =
      '[White "th3atarist"]\n[Black "rival"]\n[UTCDate "2026.12.01"]\n[WhiteElo "1234"]\n\n1. e4 e5 2. Nf3 Nc6 *';
    const noted = plain.replace('2. Nf3', '2. Nf3 { I wanted to hit e5 }');
    const id = (await post('/games/import', { pgn: plain })).json().results[0].gameId;
    const again = (await post('/games/import', { pgn: noted })).json();
    expect(again.results[0]).toMatchObject({ status: 'annotated', gameId: id });

    const review = (await get(`/games/${id}/review`)).json();
    expect(review).toMatchObject({ analysed: false, submittedAt: null, comparison: null });
    expect(review.pgnNotes).toEqual([{ ply: 3, note: 'I wanted to hit e5' }]);

    const saved = (
      await app.inject({
        method: 'PUT',
        url: `/api/v1/games/${id}/review`,
        payload: { marks: [{ ply: 3, note: 'e5 hangs?' }] },
      })
    ).json();
    expect(saved.marks).toEqual([{ ply: 3, note: 'e5 hangs?' }]);
    const submitted = (await post(`/games/${id}/review/submit`, { marks: saved.marks })).json();
    expect(submitted.submittedAt).toBeTruthy();

    await post('/plan/log', { kind: 'reading', minutes: 30, note: 'Logical Chess, game 3' });
    await post('/plan/log', { kind: 'phone_puzzles', minutes: 15 });
    const plan = (await get('/plan')).json();
    expect(plan.targets.games).toBe(7);
    expect(plan.done).toMatchObject({ selfReviews: 1, readingMinutes: 30, phonePuzzleDays: 1 });
    expect(plan.toReview.map((g: { gameId: string }) => g.gameId)).not.toContain(id);
    expect(plan.log[0].kind).toBe('phone_puzzles');

    await app.inject({ method: 'PUT', url: '/api/v1/plan/targets', payload: { games: 5 } });
    expect((await get('/plan')).json().targets).toMatchObject({ games: 5, puzzles: 60 });

    const rating = (await get('/analytics/rating')).json();
    expect(rating.points).toEqual([expect.objectContaining({ gameId: id, rating: 1234 })]);
    expect(rating.weeks.at(-1).games).toBe(0);
    expect((await get('/analytics/time')).json().games).toBe(0);
  });

  it('stores study games for guess-the-move', async () => {
    const g = (
      await post('/study', {
        title: 'Logical Chess game 1',
        side: 'white',
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 *',
      })
    ).json();
    expect(g.total).toBe(3);
    expect(
      (await post('/study', { title: 'x', side: 'white', pgn: '1. e4 e4 *' })).statusCode,
    ).toBe(400);
    const r = (await post(`/study/${g.id}/result`, { matched: 2 })).json();
    expect(r).toMatchObject({ bestMatched: 2, lastMatched: 2, attempts: 1 });
    await post(`/study/${g.id}/result`, { matched: 1 });
    const detail = (await get(`/study/${g.id}`)).json();
    expect(detail).toMatchObject({ bestMatched: 2, lastMatched: 1, attempts: 2 });
    expect(detail.pgn).toContain('Bb5');
  });
});
