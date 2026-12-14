import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { CctvAttemptResponse } from '@chesslab/api-contracts';
import { CctvPage, Verdict } from './CctvPage';

afterEach(() => vi.unstubAllGlobals());

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

describe('CctvPage', () => {
  it('walks the steps without showing any engine output', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              position: {
                exerciseId: '00000000-0000-0000-0000-0000000000aa',
                fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
                prevFen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3',
                lastMove: { uci: 'd1h5', san: 'Qh5' },
                sideToMove: 'black',
                gameName: 'rival vs me - 011226',
                playedAt: null,
                gameId: '00000000-0000-0000-0000-0000000000bb',
                ply: 6,
                attemptsBefore: 0,
              },
            }),
          ),
      ),
    );
    wrap(<CctvPage />);
    expect(await screen.findByText('Qh5')).toBeTruthy();
    // Black has no checks here: saying so is right, and feedback comes from the board alone.
    fireEvent.click(screen.getByRole('button', { name: 'No checks' }));
    expect(screen.getByRole('status').textContent).toMatch(/There were no checks/);
    fireEvent.click(screen.getByRole('button', { name: 'Next: Captures' }));
    expect(screen.getByText('Nothing listed yet.')).toBeTruthy();
    expect(screen.queryByText(/engine/i)).toBeNull();
  });
});

describe('Verdict', () => {
  it('reports each step separately', () => {
    const none = { found: [], missed: [], wrong: [], ok: true };
    const r: CctvAttemptResponse = {
      result: {
        checks: none,
        captures: none,
        threats: { found: [], missed: [], wrong: [{ uci: 'b8c6', san: 'Nc6' }], ok: false },
        safeMove: false,
        vulnAware: false,
        moveGrade: 'incorrect',
      },
      facts: { checks: [], captures: [], threats: [] },
      vulnerabilities: {
        safe: false,
        hanging: [],
        mates: [{ uci: 'h5f7', san: 'Qxf7#' }],
        forks: [],
        checks: [],
      },
      moveSan: 'Nf6',
      best: { uci: 'g7g6', san: 'g6' },
      acceptableSan: ['Qe7'],
      lines: [['g6', 'Qf3']],
      explanation: 'Nf6 allowed Qxf7#.',
      gameMoveSan: 'Nf6',
      timeMs: 42_000,
      targetMs: 30_000,
    };
    wrap(<Verdict r={r} />);
    expect(screen.getByText('Qxf7# is mate.')).toBeTruthy();
    expect(screen.getByText('The best was g6.', { exact: false })).toBeTruthy();
    expect(screen.getByText(/Not threats: Nc6./)).toBeTruthy();
    expect(screen.getByText('0:42')).toBeTruthy();
  });
});
