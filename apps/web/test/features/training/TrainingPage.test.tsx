import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { TrainingPage } from '../../../src/features/training/TrainingPage';

vi.mock('../../../src/components/Board', () => ({
  Board: ({
    fen,
    onMove,
    interactive,
    hint,
  }: {
    fen?: string;
    onMove?: (uci: string) => void;
    interactive?: boolean;
    hint?: string | null;
  }) => (
    <div data-hint={hint ?? ''} data-fen={fen ?? ''} data-testid="board">
      {['d2d3', 'c4f7', 'h5e5'].map((u) => (
        <button key={u} disabled={!interactive} onClick={() => onMove?.(u)}>
          play {u}
        </button>
      ))}
    </div>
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
  gameName: 'me vs rival - 011226',
  playedAt: null,
  seenBefore: false,
  movesToFind: 2,
};

function mockApi(next: unknown) {
  const calls: { url: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith('/training/next')) return new Response(JSON.stringify(next));
      if (url.includes('/hint')) return new Response(JSON.stringify({ square: 'h5' }));
      if (url.endsWith('/check')) {
        const moves = (JSON.parse(String(init!.body)) as { moves: string[] }).moves;
        const last = moves.at(-1);
        const body =
          last === 'd2d3'
            ? { status: 'wrong' }
            : moves.length === 1
              ? { status: 'continue', reply: { san: 'Ke7', uci: 'e8e7' } }
              : { status: 'solved', alternative: false };
        return new Response(JSON.stringify(body));
      }
      return new Response(
        JSON.stringify({
          grade: 'incorrect',
          playedSan: 'd3',
          bestSan: 'Qxf7#',
          acceptableSan: [],
          solutionLine: ['Qxf7#'],
          explanation: 'You had a forced mate in one: Qxf7#.',
          gameMoveSan: 'Nf3',
          tactic: 'Pin',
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
  it('says try again on a wrong move and reveals only when asked', async () => {
    const calls = mockApi({
      exercise,
      dueCount: 3,
      nextDueAt: null,
      session: { reviews: 1, newLeft: 2, backlog: 40, newPerDay: 10, focus: ['missed_mate'] },
    });
    renderPage();
    // The prompt is neutral: nothing gives away the kind of problem before it is solved.
    expect(await screen.findByText('White to move. What would you play?')).toBeTruthy();
    expect(screen.queryByText(exercise.prompt)).toBeNull();
    expect(screen.queryByText('Missed mate')).toBeNull();
    expect(screen.queryByText('Your biggest weakness')).toBeNull();
    expect(screen.queryByText(/waiting for later days/)).toBeNull();
    expect(screen.getByText('me vs rival - 011226')).toBeTruthy();
    fireEvent.click(screen.getByText('play d2d3'));
    expect(await screen.findByText('Not the move. Try again.')).toBeTruthy();
    // Nothing is revealed or recorded yet.
    expect(screen.queryByText(/forced mate in one/)).toBeNull();
    expect(calls.some((c) => c.url.endsWith('/training/attempts'))).toBe(false);

    await waitFor(() => expect(screen.getByText<HTMLButtonElement>('Hint').disabled).toBe(false));
    fireEvent.click(screen.getByText('Hint'));
    await waitFor(() => expect(screen.getByTestId('board').dataset.hint).toBe('h5'));

    fireEvent.click(screen.getByText('Show solution'));
    expect(await screen.findByText('Here is the solution.')).toBeTruthy();
    expect(screen.getByText(/forced mate in one/)).toBeTruthy();
    expect(screen.getByText('Missed mate')).toBeTruthy();
    expect(screen.getByText('Your biggest weakness')).toBeTruthy();
    const post = calls.find((c) => c.url.endsWith('/training/attempts'));
    expect(post?.body).toMatchObject({
      exerciseId: exercise.id,
      moveUci: 'd2d3',
      retries: 1,
      hints: 1,
      revealed: true,
    });
  });

  it('needs the whole sequence: the reply is played, then the next move solves it', async () => {
    const calls = mockApi({
      exercise,
      dueCount: 3,
      nextDueAt: null,
      session: { reviews: 1, newLeft: 2, backlog: 40, newPerDay: 10, focus: ['missed_mate'] },
    });
    renderPage();
    // The number of moves to find is not shown: in a game nobody tells you.
    fireEvent.click(await screen.findByText('play c4f7'));
    expect(screen.queryByText(/moves of the sequence/)).toBeNull();
    expect(await screen.findByText(/Ke7 is the reply. Keep going./)).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/training/attempts'))).toBe(false);
    await waitFor(() =>
      expect(screen.getByText<HTMLButtonElement>('play h5e5').disabled).toBe(false),
    );
    fireEvent.click(screen.getByText('play h5e5'));
    expect(await screen.findByText('Solved!')).toBeTruthy();
    expect(screen.getByText('Pin')).toBeTruthy();
    const post = calls.find((c) => c.url.endsWith('/training/attempts'));
    expect(post?.body).toMatchObject({ moveUci: 'c4f7', retries: 0, hints: 0, revealed: false });
    const checks = calls.filter((c) => c.url.endsWith('/check')).map((c) => c.body);
    expect(checks).toEqual([{ moves: ['c4f7'] }, { moves: ['c4f7', 'h5e5'] }]);
    // The board shows where you finished; the reset button goes back to the puzzle.
    expect(screen.getByTestId('board').dataset.fen).not.toBe(exercise.fen);
    fireEvent.click(screen.getByRole('button', { name: 'Back to the puzzle position' }));
    expect(screen.getByTestId('board').dataset.fen).toBe(exercise.fen);
  });

  it('shows an empty state when nothing is due', async () => {
    mockApi({
      exercise: null,
      dueCount: 0,
      nextDueAt: null,
      session: { reviews: 0, newLeft: 0, backlog: 0, newPerDay: 10, focus: [] },
    });
    renderPage();
    expect(await screen.findByText('No exercises are due right now.')).toBeTruthy();
  });

  it("says when today's session is done and more are waiting", async () => {
    mockApi({
      exercise: null,
      dueCount: 0,
      nextDueAt: null,
      session: { reviews: 0, newLeft: 0, backlog: 40, newPerDay: 10, focus: [] },
    });
    renderPage();
    expect(await screen.findByText("Today's session is done")).toBeTruthy();
    expect(screen.getByText(/10 new exercises come in tomorrow/)).toBeTruthy();
  });
});
