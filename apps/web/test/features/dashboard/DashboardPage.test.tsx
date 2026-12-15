import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderPage } from '../../helpers';
import { DashboardPage } from '../../../src/features/dashboard/DashboardPage';

const overview = vi.hoisted(() => ({ current: {} }));

vi.mock('../../../src/lib/api', () => ({
  api: {
    overview: async () => overview.current,
    games: async () => ({ games: [], total: 0 }),
    lichessPractice: async () => ({ games: 0, groups: [] }),
    readiness: async () => ({ status: 'ready', database: 'up', migration: 'x' }),
  },
}));

const base = (due: number, pattern: unknown) => ({
  games: { total: 12, analysed: 12, pendingAnalyses: 0 },
  training: { exercises: 48, due, attempts: 22, accuracy: 0.45 },
  lastGame: null,
  insight: { category: 'allowed_tactic', gamesWith: 5, ofGames: 10, due, pattern },
});

describe('DashboardPage', () => {
  it('names the specific pattern, a recent example and a habit', async () => {
    overview.current = base(3, {
      text: "missed what your opponent's knight could do",
      tip: 'Before each move, look at every check, capture and threat your opponent would have after it.',
      count: 3,
      example: { gameId: 'g9', gameName: 'Me vs rival - 141226', move: '18. f3' },
    });
    renderPage(<DashboardPage />);
    expect(await screen.findByText("missed what your opponent's knight could do")).toBeTruthy();
    expect(screen.getByText(/\(3 times\)/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '18. f3 in Me vs rival - 141226' })).toBeTruthy();
    expect(screen.getByText(/look at every check, capture and threat/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Train · 3 due/ })).toBeTruthy();
  });

  it('hides the Train button when nothing is due', async () => {
    overview.current = base(0, null);
    renderPage(<DashboardPage />);
    expect(await screen.findByText(/In 5 of your last 10 analysed games/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Train/ })).toBeNull();
  });

  it('does not say "most often" about a pattern seen once', async () => {
    overview.current = base(1, {
      text: 'left your knight where it could be taken',
      tip: 'Check it is protected.',
      count: 1,
      example: { gameId: 'g9', gameName: 'Me vs rival - 141226', move: '17. Ne3' },
    });
    renderPage(<DashboardPage />);
    expect(await screen.findByText(/Most recently you/)).toBeTruthy();
    expect(screen.queryByText(/Most often/)).toBeNull();
  });
});
