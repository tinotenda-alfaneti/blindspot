import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { GamePage } from './GamePage';
import type { SelfReviewResponse } from '@chesslab/api-contracts';

vi.mock('../../components/Board', () => ({
  Board: ({ fen }: { fen: string }) => <div data-testid="board">{fen}</div>,
}));

const positions = [
  {
    ply: 0,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moveUci: null,
    moveSan: null,
    clockMs: null,
  },
  {
    ply: 1,
    fen: 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1',
    moveUci: 'f2f3',
    moveSan: 'f3',
    clockMs: null,
  },
  {
    ply: 2,
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
    moveUci: 'e7e5',
    moveSan: 'e5',
    clockMs: null,
  },
  {
    ply: 3,
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    moveUci: 'g2g4',
    moveSan: 'g4',
    clockMs: null,
  },
];
const game = {
  id: 'g1',
  white: 'th3atarist',
  black: 'rival',
  result: '0-1',
  source: 'other',
  playedAt: null,
  importedAt: '2026-12-01T00:00:00Z',
  eco: null,
  opening: null,
  timeControl: null,
  playerColor: 'white',
  plies: 3,
  analysisStatus: 'done',
  pgn: '',
  headers: {},
  positions,
};
const analysis = {
  id: 'a1',
  status: 'done',
  progress: 4,
  total: 4,
  engine: 'Stockfish 19',
  limits: { depth: 18, multipv: 3 },
  error: null,
  createdAt: '2026-12-01T00:00:00Z',
  finishedAt: '2026-12-01T00:01:00Z',
  evals: positions.map((p, i) => ({
    ply: p.ply,
    depth: 18,
    terminal: null,
    lines: [i === 3 ? { pv: ['d8h4'], cp: null, mate: -1 } : { pv: ['e2e4'], cp: 30, mate: null }],
  })),
  mistakes: [
    {
      id: 'm1',
      ply: 3,
      severity: 'blunder',
      category: 'allowed_mate',
      playedSan: 'g4',
      bestSan: 'e4',
      bestLine: ['e4'],
      replyLine: ['Qh4#'],
      winBefore: 45,
      winAfter: 0,
      explanation: 'After g4, your opponent has a forced mate in one: Qh4#.',
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

const review = (submitted: boolean): SelfReviewResponse => ({
  gameId: 'g1',
  marks: submitted ? [{ ply: 3, note: 'Felt risky' }] : [],
  submittedAt: submitted ? '2026-12-01T00:00:00.000Z' : null,
  pgnNotes: [],
  analysed: true,
  comparison: submitted
    ? {
        found: [{ ply: 3, reasons: ['mistake'] }],
        missed: [{ ply: 1, reasons: ['only_move'] }],
        extra: [],
      }
    : null,
  moveTimes: [],
  timeUse: null,
});

const serve = (submitted: boolean) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.endsWith('/analysis')
              ? { analysis }
              : url.endsWith('/review')
                ? review(submitted)
                : game,
          ),
        ),
    ),
  );

const renderAt = (path: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/games/:id" element={<GamePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('GamePage', () => {
  it('hides the engine until the player has reviewed the game', async () => {
    serve(false);
    renderAt('/games/g1?ply=3');
    expect(await screen.findByText('Review it yourself first')).toBeTruthy();
    expect(screen.queryByText(/forced mate in one/)).toBeNull();
    expect(screen.queryByText('CCTV scorecard')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /as critical/ }));
    expect(screen.getByRole('textbox')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip to the engine' }));
    expect(await screen.findByText(/forced mate in one/)).toBeTruthy();
  });

  it('jumps to a mistake from the URL and navigates with the keyboard', async () => {
    serve(true);
    renderAt('/games/g1?ply=3');
    expect(await screen.findByText('You spotted 1 of 2 critical moments.')).toBeTruthy();
    expect(await screen.findByText(/forced mate in one/)).toBeTruthy();
    expect(screen.getByTestId('board').textContent).toBe(positions[3]!.fen);
    expect(screen.getAllByText('#-1').length).toBeGreaterThan(0);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByTestId('board').textContent).toBe(positions[2]!.fen);
    expect(screen.getByText('Stockfish 19 · depth 18 · 1 mistake found')).toBeTruthy();
    // allowed_mate is a Vulnerabilities miss on the CCTV scorecard.
    const row = screen.getByText('Vulnerabilities').closest('tr')!;
    expect(row.textContent).toMatch(/Vulnerabilities1/);
    expect(screen.getByText('Checks').closest('tr')!.textContent).toMatch(/✓/);
  });
});
