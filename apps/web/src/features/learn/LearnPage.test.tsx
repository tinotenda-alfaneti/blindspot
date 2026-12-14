import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { LearnPage } from './LearnPage';

afterEach(() => vi.unstubAllGlobals());

const resource = {
  id: 'lichess-hanging-piece',
  title: 'Lichess puzzles: Hanging piece',
  url: 'https://lichess.org/training/hangingPiece',
  source: 'official',
  topic: 'tactics',
  subtopic: 'hanging pieces',
  needs: ['hanging_pieces'],
  difficulty: 'beginner',
  prerequisites: [],
  type: 'puzzles',
  why: 'Puzzles built around undefended pieces.',
  learn: 'Check what is attacked.',
  lastVerified: '2026-12-13',
};
const need = {
  key: 'hanging_pieces',
  label: 'Leaving pieces undefended',
  gamesWith: 4,
  ofGames: 10,
  persistent: true,
  score: 12,
};

describe('LearnPage', () => {
  it('explains a recommendation and records completion', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? new Response(JSON.stringify({ status: 'completed', exercisesQueued: 3 }))
        : new Response(
            JSON.stringify({
              analysedGames: 10,
              needs: [need],
              recommendations: [
                {
                  need,
                  resource,
                  practice: null,
                  status: null,
                  struggling: 'Leaving pieces undefended: in 4 of your last 10 analysed games.',
                  practiseNext: 'Then train the 3 exercises.',
                  exercisesAvailable: 3,
                },
              ],
              transfer: [],
              statuses: {},
              catalogue: [resource],
            }),
          ),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <LearnPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/in 4 of your last 10 analysed games/)).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Hanging piece/ });
    expect(links[0]!.getAttribute('href')).toBe('https://lichess.org/training/hangingPiece');
    expect(screen.getByText('Recurring')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Completed' })[0]!);
    expect(await screen.findByText(/3 related exercises are due now/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pathways/resources/lichess-hanging-piece',
      expect.objectContaining({ method: 'PUT' }),
    );
  });
});
