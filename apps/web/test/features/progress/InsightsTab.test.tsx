import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { InsightsResponse } from '@blindspot/api-contracts';
import { InsightsTab } from '../../../src/features/progress/InsightsTab';

afterEach(() => vi.unstubAllGlobals());

const stat = (all: number | null, recent: number | null, n: number) => ({ all, recent, n });
const strategyRow = (structure: 'all' | 'open' | 'semi_open' | 'closed', moves: number) => ({
  structure,
  moves,
  overall: stat(77.7, 78.9, moves),
  defending: stat(86.6, 90, 10),
  balanced: stat(66.5, 60, 10),
  pressing: stat(72.8, 70, 10),
  pawnMoves: stat(74.5, 75, 10),
  pieceMoves: stat(78.7, 80, 10),
});

const insights: InsightsResponse = {
  games: { analysed: 98, recent: 10 },
  phases: {
    overall: stat(81.3, 83.5, 2979),
    opening: stat(83.8, 83.1, 1158),
    middlegame: stat(77.7, 78.9, 1056),
    endgame: stat(83, 93.1, 765),
  },
  openings: {
    accuracy: stat(83.8, 83.1, 1158),
    mistakesPerGame: stat(0.378, 0.4, 37),
    bookMoves: stat(3.041, 3.4, 98),
    leftFirst: stat(0.592, 0.3, 98),
    outOfBookAccuracy: stat(81.5, 86.1, 58),
    outOfBookMistakes: [{ gameId: 'g3', gameName: 'Me vs Cy - 121226', ply: 7, move: '4. Ng5' }],
    byOpening: [
      {
        name: 'Italian Game',
        color: 'white',
        games: 10,
        wins: 5,
        draws: 1,
        accuracy: 80.4,
        openingAccuracy: 88.4,
        bookMoves: 3.5,
        variation: 'Italian Game: Anti-Fried Liver Defense',
      },
      {
        name: 'Scotch Game',
        color: 'black',
        games: 5,
        wins: 1,
        draws: 0,
        accuracy: 79.9,
        openingAccuracy: 82.2,
        bookMoves: 3.5,
        variation: null,
      },
    ],
  },
  tactics: {
    found: [
      {
        kind: 'fork',
        stat: stat(0.8, 0.5, 10),
        missed: [{ gameId: 'g1', gameName: 'Me vs Bob - 101226', ply: 21, move: '11. Nc7+' }],
      },
    ],
    allowed: [{ kind: 'free_piece', stat: stat(2.9, 2, 28), examples: [] }],
  },
  strategy: [
    strategyRow('all', 1056),
    strategyRow('open', 614),
    strategyRow('semi_open', 89),
    strategyRow('closed', 0),
  ],
  endgames: {
    fromPosition: [
      {
        from: 'better',
        games: 17,
        wins: 11,
        draws: 3,
        losses: 3,
        list: [{ gameId: 'g2', gameName: 'Me vs Ann - 111226', points: 1 }],
      },
      { from: 'equal', games: 8, wins: 1, draws: 1, losses: 6, list: [] },
      { from: 'worse', games: 25, wins: 3, draws: 1, losses: 21, list: [] },
    ],
    accuracy: stat(83, 93.1, 765),
    byKind: [{ kind: 'rook', stat: stat(76.1, 82.6, 173) }],
  },
};

describe('InsightsTab', () => {
  it('shows phase accuracy and each section', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(insights))),
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <InsightsTab />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Middlegame')).toBeTruthy();

    // Openings: by colour.
    expect(screen.getByText('Opening accuracy')).toBeTruthy();
    expect(screen.getByText('Italian Game')).toBeTruthy();
    expect(screen.getByText('Mostly Italian Game: Anti-Fried Liver Defense')).toBeTruthy();
    expect(screen.getByText('Book moves per game')).toBeTruthy();
    expect(screen.getByText('3.0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('link', { name: 'Me vs Cy - 121226' }).getAttribute('href')).toBe(
      '/games/g3?ply=6',
    );
    fireEvent.click(screen.getByRole('button', { name: 'As Black' }));
    expect(screen.getByText('Scotch Game')).toBeTruthy();
    expect(screen.queryByText('Italian Game')).toBeNull();

    // Tactics: found with missed examples linking to the position, then allowed.
    fireEvent.click(screen.getByRole('tab', { name: 'Tactics' }));
    expect(screen.getByText('Forks')).toBeTruthy();
    expect(screen.getByText('80%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const link = screen.getByRole('link', { name: 'Me vs Bob - 101226' });
    expect(link.getAttribute('href')).toBe('/games/g1?ply=20');
    fireEvent.click(screen.getByRole('button', { name: 'Allowed' }));
    expect(screen.getByText('Hung pieces')).toBeTruthy();

    // Strategy: structure filter.
    fireEvent.click(screen.getByRole('tab', { name: 'Strategy' }));
    expect(screen.getByText('Defending (when worse)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Closed' }));
    expect(screen.getByText('No middlegame moves with this structure yet.')).toBeTruthy();

    // Endgames: results from better / equal / worse, accuracy by type.
    fireEvent.click(screen.getByRole('tab', { name: 'Endgames' }));
    expect(screen.getByText('From an equal position')).toBeTruthy();
    expect(screen.getByText('65%')).toBeTruthy();
    expect(screen.getByText('Rook')).toBeTruthy();
  });
});
