import { describe, expect, it } from 'vitest';
import { planSession, type QueueCard } from '../../../src/modules/training/queue.js';

const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const card = (id: string, over: Partial<QueueCard> = {}): QueueCard => ({
  id,
  category: 'hanging_piece',
  difficulty: 1,
  dueAt: day(1),
  attempts: 0,
  playedAt: day(1),
  timeControl: '900+10',
  ...over,
});
const opts = {
  focus: ['allowed_tactic', 'missed_tactic', 'hanging_piece'],
  newToday: 0,
  newPerDay: 3,
  timeClasses: ['rapid', 'classical'],
};

describe('planSession', () => {
  it('puts every due review first, oldest due first', () => {
    const plan = planSession(
      [
        card('new1'),
        card('rev-late', { attempts: 2, dueAt: day(5) }),
        card('rev-early', { attempts: 1, dueAt: day(2) }),
      ],
      opts,
    );
    expect(plan.order.map((c) => c.id)).toEqual(['rev-early', 'rev-late', 'new1']);
    expect(plan.reviews).toBe(2);
  });

  it('puts the positions the player commented on first among new ones, any time control', () => {
    const plan = planSession(
      [
        card('focus', { category: 'allowed_tactic' }),
        card('noted', { category: 'missed_trade', noted: true }),
        card('noted-blitz', { timeControl: '180+0', noted: true }),
        card('blitz', { timeControl: '180+0' }),
      ],
      opts,
    );
    // Among commented ones, the usual order: biggest weakness first.
    expect(plan.order.map((c) => c.id)).toEqual(['noted-blitz', 'noted', 'focus']);
  });

  it('caps new exercises per day and keeps the rest as backlog', () => {
    const cards = Array.from({ length: 8 }, (_, i) => card(`n${i}`));
    const plan = planSession(cards, opts);
    expect(plan.newLeft).toBe(3);
    expect(plan.backlog).toBe(5);
    // Already introduced two today: one left.
    expect(planSession(cards, { ...opts, newToday: 2 }).newLeft).toBe(1);
    expect(planSession(cards, { ...opts, newToday: 5 }).newLeft).toBe(0);
  });

  it('orders new exercises by biggest weakness, then newest game', () => {
    const plan = planSession(
      [
        card('hang-old', { category: 'hanging_piece', playedAt: day(1) }),
        card('other', { category: 'missed_mate', playedAt: day(9) }),
        card('allowed', { category: 'allowed_tactic', playedAt: day(1) }),
        card('missed-new', { category: 'missed_tactic', playedAt: day(8) }),
        card('missed-old', { category: 'missed_tactic', playedAt: day(3) }),
      ],
      { ...opts, newPerDay: 10 },
    );
    expect(plan.order.map((c) => c.id)).toEqual([
      'allowed',
      'missed-new',
      'missed-old',
      'hang-old',
      'other',
    ]);
  });

  it('leaves new exercises from blitz and daily games out, but still reviews seen ones', () => {
    const plan = planSession(
      [
        card('blitz-new', { timeControl: '300+3' }),
        card('daily-new', { timeControl: '1/86400' }),
        card('blitz-review', { timeControl: '300+3', attempts: 1 }),
        card('rapid-new'),
      ],
      opts,
    );
    expect(plan.order.map((c) => c.id)).toEqual(['blitz-review', 'rapid-new']);
    expect(plan.backlog).toBe(0);
  });
});
