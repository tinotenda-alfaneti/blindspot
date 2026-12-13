import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { TrainingPage } from './TrainingPage';

vi.mock('../../components/Board', () => ({
  Board: ({ onMove, interactive }: { onMove?: (uci: string) => void; interactive?: boolean }) => (
    <button disabled={!interactive} onClick={() => onMove?.('d2d3')}>
      play d3
    </button>
  ),
}));

const exercise = {
  id: '11111111-1111-1111-1111-111111111111',
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3',
  sideToMove: 'white',
  prompt: 'There is a forced checkmate. Find the first move.',
  category: 'missed_mate',
  difficulty: 1,
  gameId: 'g1',
  ply: 5,
  opponent: 'rival',
  playedAt: null,
  seenBefore: false,
};

function mockApi(next: unknown) {
  const calls: { url: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith('/training/next')) return new Response(JSON.stringify(next));
      return new Response(
        JSON.stringify({
          grade: 'incorrect',
          playedSan: 'd3',
          bestSan: 'Qxf7#',
          acceptableSan: [],
          solutionLine: ['Qxf7#'],
          explanation: 'You had a forced mate in one: Qxf7#.',
          gameMoveSan: 'Nf3',
          nextDueAt: new Date().toISOString(),
          intervalDays: 1,
        }),
      );
    }),
  );
  return calls;
}

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <TrainingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('TrainingPage', () => {
  it('submits a move and shows feedback with the solution', async () => {
    const calls = mockApi({ exercise, dueCount: 3, nextDueAt: null });
    renderPage();
    expect(await screen.findByText(exercise.prompt)).toBeTruthy();
    fireEvent.click(screen.getByText('play d3'));
    expect(await screen.findByText('Not quite.')).toBeTruthy();
    expect(screen.getByText(/forced mate in one/)).toBeTruthy();
    expect(screen.getByText('Next review in 1 day.')).toBeTruthy();
    const post = calls.find((c) => c.url.endsWith('/training/attempts'));
    expect(post?.body).toMatchObject({ exerciseId: exercise.id, moveUci: 'd2d3' });
    // The board is locked after answering.
    expect((screen.getByText('play d3') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows an empty state when nothing is due', async () => {
    mockApi({ exercise: null, dueCount: 0, nextDueAt: null });
    renderPage();
    expect(await screen.findByText('No exercises are due right now.')).toBeTruthy();
  });
});
