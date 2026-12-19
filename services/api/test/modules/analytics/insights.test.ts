import { describe, expect, it } from 'vitest';
import type { GameInsights, InsightMove } from '@blindspot/chess-domain';
import {
  buildInsights,
  RECENT_GAMES,
  type InsightGame,
} from '../../../src/modules/analytics/insights.js';

const move = (over: Partial<InsightMove>): InsightMove => ({
  ply: 1,
  phase: 'middlegame',
  accuracy: 100,
  winBefore: 50,
  drop: 0,
  structure: 'open',
  pawnMove: false,
  endgame: null,
  ...over,
});

const game = (i: number, insights: Partial<GameInsights>, over: Partial<InsightGame> = {}) =>
  ({
    id: `g${i}`,
    name: `Game ${i}`,
    date: new Date(2026, 11, 30 - i),
    result: '1-0',
    playerColor: 'white',
    opening: 'Italian Game: Two Knights Defense',
    insights: { moves: [], chances: [], allowed: [], endgameEntry: null, book: null, ...insights },
    ...over,
  }) satisfies InsightGame;

describe('buildInsights', () => {
  it('splits recent games from all games and rates tactics found', () => {
    const games: InsightGame[] = [];
    for (let i = 0; i < RECENT_GAMES + 2; i++) {
      // Recent games find their forks; the two oldest miss them.
      const found = i < RECENT_GAMES;
      games.push(
        game(i, {
          moves: [move({ phase: 'opening', accuracy: found ? 100 : 0, drop: found ? 0 : 40 })],
          chances: [{ ply: 21, kind: 'fork', found, bestSan: 'Nc7+' }],
          allowed: i === 0 ? [{ ply: 30, kind: 'pin', found: true, bestSan: 'Bb5' }] : [],
        }),
      );
    }
    const r = buildInsights(games);
    expect(r.games).toEqual({ analysed: 12, recent: 10 });

    const fork = r.tactics.found.find((t) => t.kind === 'fork')!;
    expect(fork.stat).toEqual({ all: 0.833, recent: 1, n: 12 });
    expect(fork.missed.map((m) => m.move)).toEqual(['11. Nc7+', '11. Nc7+']);
    expect(r.tactics.found.map((t) => t.kind)).toEqual(['fork']);

    const pin = r.tactics.allowed.find((t) => t.kind === 'pin')!;
    expect(pin.stat).toEqual({ all: 0.8, recent: 1, n: 1 });

    expect(r.openings.accuracy.recent).toBe(100);
    expect(r.openings.accuracy.all).toBeLessThan(100);
    expect(r.openings.mistakesPerGame).toEqual({ all: 0.167, recent: 0, n: 2 });
    expect(r.openings.byOpening).toEqual([
      expect.objectContaining({ name: 'Italian Game', color: 'white', games: 12, wins: 12 }),
    ]);
  });

  it('groups strategy by structure and endgames by entry and kind', () => {
    const r = buildInsights([
      game(
        0,
        {
          moves: [
            move({ winBefore: 20, accuracy: 50, structure: 'closed' }),
            move({ winBefore: 80, accuracy: 90, pawnMove: true }),
            move({ phase: 'endgame', endgame: 'rook', accuracy: 70 }),
          ],
          endgameEntry: { ply: 60, win: 80 },
        },
        { result: '1/2-1/2' },
      ),
      game(1, { endgameEntry: { ply: 50, win: 20 } }, { result: '0-1' }),
    ]);
    const all = r.strategy.find((s) => s.structure === 'all')!;
    expect(all.moves).toBe(2);
    expect(all.defending.all).toBe(50);
    expect(all.pressing.all).toBe(90);
    expect(all.pawnMoves.all).toBe(90);
    expect(r.strategy.find((s) => s.structure === 'closed')!.moves).toBe(1);

    const better = r.endgames.fromPosition.find((f) => f.from === 'better')!;
    expect(better).toMatchObject({ games: 1, wins: 0, draws: 1, losses: 0 });
    expect(r.endgames.fromPosition.find((f) => f.from === 'worse')!.losses).toBe(1);
    expect(r.endgames.byKind).toEqual([{ kind: 'rook', stat: { all: 70, recent: 70, n: 1 } }]);
  });

  it('counts book moves, who left the book and how that move went', () => {
    const book = (playerMoves: number, leftPly: number, leftBy: 'white' | 'black') => ({
      playerMoves,
      leftPly,
      leftBy,
      variation: 'Italian Game: Two Knights Defense',
      leftSan: 'Ng5',
    });
    const r = buildInsights([
      game(0, {
        book: book(3, 7, 'white'),
        moves: [move({ ply: 7, phase: 'opening', accuracy: 20, drop: 30 })],
      }),
      game(1, { book: book(2, 6, 'black') }),
      game(2, {}),
    ]);
    expect(r.openings.bookMoves).toEqual({ all: 2.5, recent: 2.5, n: 2 });
    expect(r.openings.leftFirst).toEqual({ all: 0.5, recent: 0.5, n: 2 });
    expect(r.openings.outOfBookAccuracy.n).toBe(1);
    expect(r.openings.outOfBookMistakes).toEqual([
      { gameId: 'g0', gameName: 'Game 0', ply: 7, move: '4. Ng5' },
    ]);
    expect(r.openings.byOpening[0]).toMatchObject({
      bookMoves: 2.5,
      variation: 'Italian Game: Two Knights Defense',
    });
  });
});
