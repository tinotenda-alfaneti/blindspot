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
    fireEvent.click(screen.getByRole('button', { name: 'Next: threats' }));
    fireEvent.click(screen.getByLabelText('They threaten checkmate'));
    fireEvent.click(screen.getByRole('button', { name: 'Next: candidates' }));
    expect(screen.getByText('No candidates yet.')).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Next: calculate' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(screen.queryByText(/Engine lines/)).toBeNull();
  });
});

describe('Verdict', () => {
  it('reports each step separately', () => {
    const r: CctvAttemptResponse = {
      result: {
        observed: true,
        threatIdentified: false,
        hangingRecognised: null,
        candidatesRelevant: true,
        decisionReasonable: false,
        replyAnticipated: null,
        moveGrade: 'incorrect',
      },
      truth: {
        lastMove: { uci: 'd1h5', san: 'Qh5' },
        newlyAttacked: ['e5', 'h7'],
        inCheck: false,
        threatened: [],
        mateThreats: [{ uci: 'h5f7', san: 'Qxf7#' }],
      },
      moveSan: 'Nf6',
      candidatesSan: ['g6', 'Nf6'],
      replySan: null,
      expectedReply: null,
      best: { uci: 'g7g6', san: 'g6' },
      acceptableSan: ['Qe7'],
      lines: [['g6', 'Qf3']],
      explanation: 'Nf6 allowed Qxf7#.',
      gameMoveSan: 'Nf6',
    };
    wrap(<Verdict r={r} />);
    expect(screen.getByText('Threats: mate with Qxf7#.')).toBeTruthy();
    expect(screen.getByText('Best was g6.')).toBeTruthy();
    expect(screen.getByText('Qh5 newly attacked e5, h7.')).toBeTruthy();
    expect(screen.getByText(/not graded/)).toBeTruthy();
  });
});
