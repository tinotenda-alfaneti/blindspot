import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { LichessPracticeResponse } from '@blindspot/api-contracts';
import { renderPage, serveApi } from '../../helpers';
import { LichessPractice } from '../../../src/features/training/LichessPractice';

afterEach(() => vi.unstubAllGlobals());

const data: LichessPracticeResponse = {
  games: 20,
  groups: [
    {
      category: 'missed_tactic',
      count: 6,
      themes: [{ theme: 'fork', label: 'Fork', url: 'https://lichess.org/training/fork' }],
    },
  ],
};

describe('LichessPractice', () => {
  it('links each weakness to Lichess puzzles in a new tab', async () => {
    serveApi({ '/training/lichess': data });
    renderPage(<LichessPractice />);
    const link = await screen.findByRole('link', { name: 'Fork ↗' });
    expect(link.getAttribute('href')).toBe('https://lichess.org/training/fork');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('6 times')).toBeTruthy();
    expect(screen.getByText(/last 20 games/)).toBeTruthy();
  });

  it('asks for analysed games when there are none', async () => {
    serveApi({ '/training/lichess': { games: 0, groups: [] } });
    renderPage(<LichessPractice />);
    expect(await screen.findByText(/Analyse a few games/)).toBeTruthy();
  });
});
