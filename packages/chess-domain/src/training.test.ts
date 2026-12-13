import { describe, expect, it } from 'vitest';
import { gradeAttempt, replaySan, scheduleNext } from './training.js';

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
  const now = new Date('2026-12-01T00:00:00Z');
  const fresh = { intervalDays: 0, reps: 0, lapses: 0 };
  const days = (d: Date) => (d.getTime() - now.getTime()) / 86_400_000;

  it('follows the initial heuristic', () => {
    expect(days(scheduleNext(fresh, 'incorrect', 5000, now).dueAt)).toBe(1);
    expect(days(scheduleNext(fresh, 'acceptable', 5000, now).dueAt)).toBe(2);
    expect(days(scheduleNext(fresh, 'best', 90_000, now).dueAt)).toBe(3);
    expect(days(scheduleNext(fresh, 'best', 5000, now).dueAt)).toBe(7);
  });

  it('doubles intervals with repeated mastery, capped at 30 days, and resets on a miss', () => {
    let card = scheduleNext(fresh, 'best', 5000, now);
    card = scheduleNext(card, 'best', 5000, now);
    expect(card.intervalDays).toBe(14);
    card = scheduleNext(card, 'best', 5000, now);
    expect(card.intervalDays).toBe(28);
    card = scheduleNext(card, 'best', 5000, now);
    expect(card.intervalDays).toBe(30);
    card = scheduleNext(card, 'incorrect', 5000, now);
    expect(card).toMatchObject({ intervalDays: 1, reps: 0, lapses: 1 });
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
