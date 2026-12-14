import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ProgressPage } from './ProgressPage';

afterEach(() => vi.unstubAllGlobals());

const piece = (piece: string, moves: number, mistakes: number, missed: number) => ({
  piece,
  moves,
  mistakes,
  blunders: mistakes,
  rate: moves ? Math.round((mistakes * 1000) / moves) / 10 : null,
  missed,
});
const overview = {
  scope: { timeClasses: ['rapid', 'classical'], excludedGames: 37 },
  pieces: [
    piece('pawn', 80, 1, 0),
    piece('knight', 40, 2, 5),
    piece('bishop', 30, 1, 1),
    piece('rook', 25, 1, 0),
    piece('queen', 30, 4, 1),
    piece('king', 10, 0, 0),
  ],
  games: { total: 63, analysed: 4, pendingAnalyses: 0 },
  training: { exercises: 5, due: 0, attempts: 5, accuracy: 0.8 },
  trends: [
    {
      from: '2026-12-10T10:13:18.000Z',
      to: '2026-12-13T20:51:17.000Z',
      games: 4,
      blunders: 0.75,
      missedTactics: 0.75,
      missedThreats: 0,
      hangingPieces: 0.25,
    },
  ],
  mistakesByCategory: [
    { category: 'missed_win', count: 2, games: 2 },
    { category: 'unclassified', count: 2, games: 1 },
  ],
  recurring: [
    {
      category: 'missed_win',
      trainingStarted: '2026-12-13T20:37:37.568Z',
      before: 0.33,
      after: 1,
      gamesBefore: 3,
      gamesAfter: 1,
    },
    {
      category: 'missed_mate',
      trainingStarted: '2026-12-13T23:25:33.560Z',
      before: 0,
      after: null,
      gamesBefore: 4,
      gamesAfter: 0,
    },
    {
      category: 'unclassified',
      trainingStarted: '2026-12-13T23:30:52.965Z',
      before: 0.5,
      after: null,
      gamesBefore: 4,
      gamesAfter: 0,
    },
  ],
  exerciseAccuracy: [
    { category: 'missed_win', attempts: 2, accuracy: 0.5 },
    { category: 'missed_mate', attempts: 1, accuracy: 1 },
    { category: 'unclassified', attempts: 2, accuracy: 1 },
  ],
  familiarity: {
    firstTry: { attempts: 5, accuracy: 0.8 },
    review: { attempts: 0, accuracy: null },
  },
  openings: [{ name: 'Scandinavian Defense', games: 4, score: 0, earlyMistakes: null }],
  phases: [
    { phase: 'opening', mistakes: 1 },
    { phase: 'middlegame', mistakes: 3 },
    { phase: 'endgame', mistakes: 0 },
  ],
  endgame: { games: 1, score: 1, mistakesPerGame: 0 },
  timePressure: { lowClockMoves: 0, lowClockRate: null, normalMoves: 93, normalRate: 4.3 },
  consistency: {
    days: [
      { date: '2026-12-01', attempts: 0 },
      { date: '2026-12-02', attempts: 0 },
    ],
    streak: 1,
  },
  cctv: {
    attempts: 0,
    window: 20,
    avgTimeMs: null,
    steps: [
      { step: 'checks', n: 0, rate: null },
      { step: 'captures', n: 0, rate: null },
      { step: 'threats', n: 0, rate: null },
      { step: 'safeMove', n: 0, rate: null },
      { step: 'vulnAware', n: 0, rate: null },
    ],
  },
  cctvInGames: [
    { letter: 'checks', recent: 0.1, previous: 0.2, total: 3 },
    { letter: 'captures', recent: 0.5, previous: 0.4, total: 9 },
    { letter: 'threats', recent: 0.3, previous: 0.3, total: 6 },
    { letter: 'vulnerabilities', recent: 1.2, previous: 1.5, total: 27 },
  ],
  lastGame: null,
  insight: null,
  recentMistakes: [],
};

describe('ProgressPage', () => {
  it('shows headline rates and switches between sections', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(overview))),
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <ProgressPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Blunders per game')).toBeTruthy();
    expect(screen.getByText('Mistakes by type')).toBeTruthy();
    expect(screen.getByText(/Counting rapid and classical games only/)).toBeTruthy();
    expect(screen.getByText(/37 other games left out/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'CCTV' }));
    expect(await screen.findByText('In your games')).toBeTruthy();
    expect(screen.getByText(/Lately you skip/).textContent).toMatch(
      /Vulnerabilities most: 1\.2 a game/,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Pieces' }));
    // Queen: 4 mistakes in 30 moves; the better move was most often a knight move.
    expect(await screen.findByText('Riskiest piece to move')).toBeTruthy();
    expect(screen.getByText(/mistakes per 100 queen moves/)).toBeTruthy();
    expect(screen.getByText(/the better move was a knight move/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Training' }));
    expect(screen.getByText('Day streak')).toBeTruthy();
    expect(screen.queryByText('Mistakes by type')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Games' }));
    expect(screen.getByText('Openings')).toBeTruthy();
    expect(screen.getByText('Endgame score')).toBeTruthy();
  });
});
