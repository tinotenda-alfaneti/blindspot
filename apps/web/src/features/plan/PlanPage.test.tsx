import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { PlanResponse } from '@chesslab/api-contracts';
import { renderPage, serveApi } from '../../test/helpers';
import { PlanPage } from './PlanPage';

afterEach(() => vi.unstubAllGlobals());

const zero = {
  games: 0,
  selfReviews: 0,
  exercises: 0,
  puzzles: 0,
  cctv: 0,
  endgames: 0,
  readingMinutes: 0,
  phonePuzzleDays: 0,
};
const plan: PlanResponse = {
  weekStart: '2026-12-14',
  targets: { ...zero, games: 7, selfReviews: 7, readingMinutes: 120, phonePuzzleDays: 5 },
  done: { ...zero, games: 3, selfReviews: 2, readingMinutes: 30 },
  streakWeeks: 2,
  focus: ['allowed_tactic'],
  phoneThemes: [{ theme: 'fork', label: 'Fork', url: 'https://lichess.org/training/fork' }],
  toReview: [{ gameId: 'g9', gameName: 'Me vs rival - 131226' }],
  log: [],
};

describe('PlanPage', () => {
  it('shows the routine, this week and logs bus puzzles', async () => {
    const fetch = serveApi({ '/plan/log': { id: 'a1' }, '/plan': plan });
    renderPage(<PlanPage />);
    expect(await screen.findByText('The routine')).toBeTruthy();
    expect(screen.getByText(/2 good weeks in a row/)).toBeTruthy();
    expect(screen.getByText('3 / 7 games')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Me vs rival - 131226' }).getAttribute('href')).toBe(
      '/games/g9',
    );
    expect(screen.getByRole('link', { name: 'Fork ↗' }).getAttribute('href')).toBe(
      'https://lichess.org/training/fork',
    );
    fireEvent.click(screen.getByRole('button', { name: 'I did my bus puzzles today' }));
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some((c) => String(c[0]).includes('/plan/log'))).toBe(true),
    );
    const call = fetch.mock.calls.find((c) => String(c[0]).includes('/plan/log'))!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ kind: 'phone_puzzles', minutes: 15 });
  });
});
