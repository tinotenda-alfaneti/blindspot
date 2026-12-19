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
    orientation,
  }: {
    orientation?: string;
    fen?: string;
    onMove?: (uci: string) => void;
    interactive?: boolean;
    hint?: string | null;
  }) => (
    <div
      data-hint={hint ?? ''}
      data-fen={fen ?? ''}
      data-orientation={orientation ?? ''}
      data-testid="board"
    >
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
  kind: 'move',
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
      if (url.endsWith('/training/exercises'))
        return new Response(
          JSON.stringify({
            exercises: [
              {
                id: exercise.id,
                kind: 'move',
                category: 'missed_mate',
                tactic: null,
                gameId: 'g1',
                gameName: 'me vs rival - 011226',
                playedAt: null,
                moveNumber: 3,
                sideToMove: 'white',
                attempts: 4,
                correct: 3,
                lastGrade: 'incorrect',
                lastAttemptAt: new Date().toISOString(),
                dueAt: new Date(Date.now() + 86_400_000).toISOString(),
                noted: true,
              },
              {
                id: '22222222-2222-2222-2222-222222222222',
                kind: 'move',
                category: 'hanging_piece',
                tactic: null,
                gameId: 'g2',
                gameName: 'rival vs me - 021226',
                playedAt: null,
                moveNumber: 10,
                sideToMove: 'black',
                attempts: 0,
                correct: 0,
                lastGrade: null,
                lastAttemptAt: null,
                dueAt: new Date().toISOString(),
                noted: false,
              },
            ],
          }),
        );
      if (url.endsWith(`/training/exercises/${exercise.id}`))
        return new Response(JSON.stringify({ ...exercise, seenBefore: true }));
      if (url.includes('/hint')) {
        const level = Number(new URL(url, 'http://x').searchParams.get('level'));
        return new Response(
          JSON.stringify({
            level,
            scan:
              level === 1
                ? [
                    { letter: 'Checks', text: '1 check' },
                    { letter: 'Captures', text: '2 captures, 1 winning material' },
                    { letter: 'Threats', text: 'nothing of yours is loose' },
                    { letter: 'Vulnerabilities', text: 'what does your move leave undefended?' },
                  ]
                : null,
            square: level >= 2 ? 'h5' : null,
            san: level === 3 ? 'Qxf7#' : null,
          }),
        );
      }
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
          yourNote: 'I panicked here and missed Qxf7.',
          yourMove: {
            kind: 'misses',
            san: 'd3',
            text: 'd3: nothing hangs after it, but it misses what the position offers.',
            exchange: null,
          },
          exchanges: {
            game: null,
            best: {
              square: 'f7',
              piece: 'pawn',
              side: 'win',
              attackers: ['bishop', 'queen'],
              defenders: ['king'],
              net: 1,
              capture: 'Qxf7#',
              text: 'f7: their pawn, attacked by bishop, queen (2), defended by king (1). You win 1 point.',
            },
          },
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

    // Hints come in steps: the CCTV scan first (no piece shown), then the piece.
    await waitFor(() =>
      expect(screen.getByText<HTMLButtonElement>('Hint: scan').disabled).toBe(false),
    );
    fireEvent.click(screen.getByText('Hint: scan'));
    expect(await screen.findByText('2 captures, 1 winning material')).toBeTruthy();
    expect(screen.getByTestId('board').dataset.hint).toBe('');
    fireEvent.click(await screen.findByText('Hint: piece'));
    await waitFor(() => expect(screen.getByTestId('board').dataset.hint).toBe('h5'));
    expect(screen.getByText('Hint: move')).toBeTruthy();

    fireEvent.click(screen.getByText('Show solution'));
    expect(await screen.findByText('Here is the solution.')).toBeTruthy();
    expect(screen.getByText(/forced mate in one/)).toBeTruthy();
    expect(screen.getByText('Missed mate')).toBeTruthy();
    expect(screen.getByText('Your biggest weakness')).toBeTruthy();
    // A verdict on the first try, and the exchange count, both from the board.
    expect(screen.getByText(/d3: nothing hangs after it/)).toBeTruthy();
    expect(screen.getByText('Count it')).toBeTruthy();
    expect(screen.getByText('I panicked here and missed Qxf7.')).toBeTruthy();
    expect(screen.getByText(/Best line, before Qxf7#/)).toBeTruthy();
    expect(screen.getByText(/attacked by bishop, queen \(2\), defended by king/)).toBeTruthy();
    const post = calls.find((c) => c.url.endsWith('/training/attempts'));
    expect(post?.body).toMatchObject({
      exerciseId: exercise.id,
      moveUci: 'd2d3',
      retries: 1,
      hints: 2,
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

  it('asks for their threat on a threat exercise, with the board on your side', async () => {
    mockApi({
      exercise: {
        ...exercise,
        kind: 'threat',
        category: 'their_threat',
        fen: '4k3/8/1b6/8/3N4/8/7P/7K b - - 0 1',
        sideToMove: 'black',
        movesToFind: 1,
      },
      dueCount: 1,
      nextDueAt: null,
      session: { reviews: 0, newLeft: 1, backlog: 0, newPerDay: 10, focus: [] },
    });
    renderPage();
    expect(
      await screen.findByText('Before your move: what does Black threaten? Play their move.'),
    ).toBeTruthy();
    expect(screen.getByTestId('board').dataset.orientation).toBe('white');
    fireEvent.click(screen.getByText('Show solution'));
    expect(await screen.findByText(/Their threat:/)).toBeTruthy();
    expect(screen.queryByText(/Best was/)).toBeNull();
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

  it('lists all exercises and opens one from the list', async () => {
    const calls = mockApi({
      exercise: null,
      dueCount: 0,
      nextDueAt: null,
      session: { reviews: 0, newLeft: 0, backlog: 0, newPerDay: 10, focus: [] },
    });
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'All exercises' }));
    expect(await screen.findByText('Move 3, White to move')).toBeTruthy();
    expect(screen.getAllByText('Your note')).toHaveLength(1);
    expect(screen.getByText(/3\/4 solved/)).toBeTruthy();
    expect(screen.getByText(/last missed/)).toBeTruthy();
    expect(screen.getByText(/^Next /)).toBeTruthy();
    expect(screen.getByText('Move 10, Black to move')).toBeTruthy();

    // The type filter is a small menu, with a count per type.
    fireEvent.click(screen.getByRole('button', { name: 'All types' }));
    const hanging = screen.getByRole('menuitemradio', { name: /^Hanging piece/ });
    fireEvent.click(hanging);
    expect(screen.queryByText('Move 3, White to move')).toBeNull();
    expect(screen.getByText('Move 10, Black to move')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hanging piece' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^All types/ }));

    fireEvent.click(screen.getByText('me vs rival - 011226'));
    expect(await screen.findByText('White to move. What would you play?')).toBeTruthy();
    expect(screen.getByText('Review')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith(`/training/exercises/${exercise.id}`))).toBe(true);
    fireEvent.click(screen.getByText('← All exercises'));
    expect(await screen.findByText('Move 3, White to move')).toBeTruthy();
  });
});
