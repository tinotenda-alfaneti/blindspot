import { describe, expect, it } from 'vitest';
import type { ResourceFile } from '@chesslab/api-contracts';
import { learningNeeds, recommend, transfer, type PGame, type PMistake } from './recommend.js';

const MID = 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 20';
const END = '4k3/pp6/8/8/8/8/PP6/4K3 w - - 0 40';
const day = (n: number) => new Date(Date.UTC(2026, 10, n));
const games: PGame[] = Array.from({ length: 12 }, (_, i) => ({
  id: `g${i + 1}`,
  date: day(i + 1),
  analysed: true,
}));
const m = (gameId: string, category: string, over: Partial<PMistake> = {}): PMistake => ({
  gameId,
  category,
  severity: 'blunder',
  fenBefore: MID,
  ...over,
});
const res = (
  id: string,
  needs: ResourceFile['needs'],
  over: Partial<ResourceFile> = {},
): ResourceFile => ({
  id,
  title: id,
  url: `https://lichess.org/${id}`,
  source: 'official',
  topic: 't',
  needs,
  difficulty: 'beginner',
  prerequisites: [],
  type: 'puzzles',
  why: 'why',
  learn: 'learn',
  lastVerified: '2026-12-13',
  ...over,
});

describe('learningNeeds', () => {
  it('counts recent games per need and separates patterns from one-offs', () => {
    const needs = learningNeeds(games, [
      m('g1', 'hanging_piece'), // too old: outside the last 10 games
      m('g5', 'hanging_piece'),
      m('g6', 'hanging_piece'),
      m('g7', 'hanging_piece', { severity: 'mistake' }),
      m('g8', 'missed_tactic'),
      m('g9', 'missed_tactic', { severity: 'inaccuracy' }), // inaccuracies do not count
      m('g10', 'unclassified', { fenBefore: END }),
    ]);
    expect(needs.map((n) => [n.key, n.gamesWith, n.persistent])).toEqual([
      ['hanging_pieces', 3, true],
      ['tactics', 1, false],
      ['endgames', 1, false],
    ]);
    expect(needs[0]!.ofGames).toBe(10);
  });
});

describe('recommend', () => {
  const needs = learningNeeds(
    games,
    ['g3', 'g4', 'g5', 'g6'].flatMap((g) => [m(g, 'missed_threat'), m(g, 'hanging_piece')]),
  );
  const catalogue = [
    res('threats-advanced', ['threat_recognition'], { difficulty: 'advanced' }),
    res('threats-basic', ['threat_recognition']),
    res('hanging', ['hanging_pieces', 'threat_recognition']),
    res('hanging-2', ['hanging_pieces']),
  ];

  it('picks one easy resource per persistent need, foundational first, never twice', () => {
    const recs = recommend(needs, catalogue, new Map(), new Map([['hanging_piece', 4]]));
    expect(recs.map((r) => [r.need.key, r.resource.id])).toEqual([
      ['hanging_pieces', 'hanging'],
      ['threat_recognition', 'threats-basic'],
    ]);
    expect(recs[0]!.practiseNext).toMatch(/4 exercises/);
    expect(recs[0]!.struggling).toMatch(/in 4 of your last 10/);
  });

  it('keeps started resources and skips completed or unhelpful ones', () => {
    const statuses = new Map([
      ['hanging', 'not_useful' as const],
      ['threats-advanced', 'started' as const],
    ]);
    const recs = recommend(needs, catalogue, statuses, new Map());
    expect(recs.map((r) => [r.resource.id, r.status])).toEqual([
      ['hanging-2', null],
      ['threats-advanced', 'started'],
    ]);
  });

  it('pairs a lesson to watch with puzzles to practise', () => {
    const withVideo = [
      ...catalogue,
      res('yt-hanging', ['hanging_pieces'], {
        type: 'video',
        source: 'community',
        url: 'https://www.youtube.com/watch?v=x',
      }),
    ];
    const recs = recommend(needs, withVideo, new Map(), new Map());
    expect([recs[0]!.resource.id, recs[0]!.practice?.id]).toEqual(['yt-hanging', 'hanging']);
  });
});

describe('transfer', () => {
  it('compares the weakness before and after completing a resource', () => {
    const t = transfer(
      [res('hanging', ['hanging_pieces'])],
      [{ resourceId: 'hanging', status: 'completed', completedAt: day(7) }],
      games,
      ['g2', 'g4', 'g6', 'g9'].map((g) => m(g, 'hanging_piece')),
      [
        { createdAt: day(8), grade: 'best', category: 'hanging_piece' },
        { createdAt: day(8), grade: 'incorrect', category: 'hanging_piece' },
        { createdAt: day(8), grade: 'best', category: 'missed_mate' },
        { createdAt: day(2), grade: 'incorrect', category: 'hanging_piece' },
      ],
    );
    expect(t).toHaveLength(1);
    expect(t[0]!.before).toEqual({ games: 6, withNeed: 3, rate: 0.5 });
    expect(t[0]!.after).toEqual({ games: 6, withNeed: 1, rate: 0.17 });
    expect(t[0]!.exercisesAfter).toEqual({ attempts: 2, accuracy: 0.5 });
  });
});
