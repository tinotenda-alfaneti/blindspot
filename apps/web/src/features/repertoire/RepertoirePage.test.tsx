import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { RepertoirePage } from './RepertoirePage';

afterEach(() => vi.unstubAllGlobals());

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const START_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

const json = (body: unknown) => new Response(JSON.stringify(body));

function renderPage(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RepertoirePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RepertoirePage', () => {
  it('shows prepared moves with their reasons and navigates into them', async () => {
    renderPage(
      vi.fn(async () =>
        json({
          moves: [
            {
              id: '00000000-0000-0000-0000-000000000001',
              color: 'white',
              parentKey: START_KEY,
              fenBefore: START,
              uci: 'e2e4',
              san: 'e4',
              positionKey: 'x',
              fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
              mover: 'white',
              comment: 'Take the centre.',
            },
          ],
        }),
      ),
    );
    const reason = (await screen.findByLabelText('Why e4?')) as HTMLInputElement;
    expect(reason.value).toBe('Take the centre.');
    expect(screen.getByText('Your move here')).toBeTruthy();
    fireEvent.click(screen.getByText('e4'));
    expect(screen.getByLabelText('Current line').textContent).toBe('e4');
    expect(screen.getByText('Their replies you have prepared for')).toBeTruthy();
  });

  it('reports where games left the repertoire', async () => {
    renderPage(
      vi.fn(async (url: string) =>
        url.includes('/repertoire/games')
          ? json({
              color: 'white',
              games: [
                {
                  gameId: '00000000-0000-0000-0000-000000000002',
                  gameName: 'me vs rival - 011226',
                  playedAt: '2026-12-01T00:00:00.000Z',
                  result: '1-0',
                  score: 1,
                  inBook: 3,
                  bookLine: ['e4', 'e5', 'Nf3'],
                  deviation: {
                    kind: 'opponent_deviated',
                    ply: 4,
                    fen: START,
                    played: 'd6',
                    expected: ['Nc6'],
                  },
                },
              ],
              unfamiliar: [{ fen: START, line: ['e4', 'e5', 'Nf3'], count: 1, replies: ['d6'] }],
              lines: [{ line: ['e4', 'e5', 'Nf3'], games: 1, score: 1, youDeviated: 0 }],
            })
          : json({ moves: [] }),
      ),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Your games' }));
    expect(await screen.findByText('Opponent surprised you: d6 (prepared: Nc6)')).toBeTruthy();
    expect(screen.getByText(/opponents played d6/)).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
  });
});
