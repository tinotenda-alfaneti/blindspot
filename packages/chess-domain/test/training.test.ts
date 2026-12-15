import { describe, expect, it } from 'vitest';
import { gradeAttempt, replaySan, scheduleNext } from '../src/training.js';

const ex = {
  fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
  bestUci: 'e1g1',
  acceptableUci: ['e1g1', 'a1a8'],
};

describe('gradeAttempt', () => {
  it('grades best, acceptable and incorrect moves', () => {
    expect(gradeAttempt(ex, 'e1g1')).toEqual({ grade: 'best', moveUci: 'e1g1', moveSan: 'O-O' });
    expect(gradeAttempt(ex, 'a1a8')?.grade).toBe('acceptable');
    expect(gradeAttempt(ex, 'e1d1')?.grade).toBe('incorrect');
  });
  it('accepts king-takes-rook castling notation as the same move', () => {
    expect(gradeAttempt(ex, 'e1h1')?.grade).toBe('best');
  });
  it('rejects illegal moves', () => {
    expect(gradeAttempt(ex, 'e1e3')).toBeNull();
  });
});

describe('scheduleNext', () => {
  const fresh = { intervalDays: 0, reps: 0, lapses: 0 };

  it('brings every exercise back the next day, from midnight, whatever the result', () => {
    const now = new Date('2026-12-15T21:30:00Z');
    for (const g of ['best', 'acceptable', 'incorrect'] as const) {
      const card = scheduleNext(fresh, g, now);
      expect(card.intervalDays).toBe(1);
      expect(card.dueAt.toISOString()).toBe('2026-12-16T00:00:00.000Z');
    }
  });

  it('still counts repetitions and misses', () => {
    const now = new Date('2026-12-15T09:00:00Z');
    let card = scheduleNext(fresh, 'best', now);
    card = scheduleNext(card, 'best', now);
    expect(card).toMatchObject({ reps: 2, lapses: 0 });
    card = scheduleNext(card, 'incorrect', now);
    expect(card).toMatchObject({ reps: 0, lapses: 1 });
  });
});

describe('replaySan', () => {
  it('replays a line and stops at the first illegal move', () => {
    const r = replaySan('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [
      'e4',
      'e5',
      'Ke3',
    ]);
    expect(r.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
  });
});
