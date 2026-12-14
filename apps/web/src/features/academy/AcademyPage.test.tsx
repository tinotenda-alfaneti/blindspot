import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AcademyPage, LessonPage } from './AcademyPage';

vi.mock('../../components/Board', () => ({
  Board: ({ onMove, interactive }: { onMove?: (uci: string) => void; interactive?: boolean }) => (
    <div>
      {['g1h1', 'a1a8'].map((u) => (
        <button key={u} disabled={!interactive} onClick={() => onMove?.(u)}>
          play {u}
        </button>
      ))}
    </div>
  ),
}));

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown) => new Response(JSON.stringify(body));

function at(path: string, fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/academy" element={<AcademyPage />} />
          <Route path="/academy/:id" element={<LessonPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const LESSON = {
  id: 'basic-mates',
  version: 1,
  order: 4,
  title: 'Basic checkmates',
  topic: 'checkmate',
  level: 'beginner',
  objective: 'Spot mates.',
  explanation: ['Checkmate needs two things.'],
  illustration: { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', caption: 'Ra8 is mate.' },
  commonMistakes: ['Stalemating instead of mating.'],
  exercises: [
    {
      fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      prompt: 'Mate in one.',
      goal: 'mate',
      moves: 1,
    },
  ],
  mastery: [
    {
      fen: '6k1/5ppp/8/8/8/8/8/3Q2K1 w - - 0 1',
      prompt: 'Mate again.',
      goal: 'mate',
      moves: 1,
    },
  ],
  progress: null,
};

describe('Academy', () => {
  it('lists lessons with progress', async () => {
    at(
      '/academy',
      vi.fn(async () =>
        json({
          lessons: [
            {
              id: 'basic-mates',
              title: 'Basic checkmates',
              topic: 'checkmate',
              level: 'beginner',
              objective: 'Spot mates.',
              exercises: 3,
              mastery: 2,
              progress: {
                version: 1,
                exercisesDone: 3,
                masteryCorrect: 2,
                masteryTotal: 2,
                completedAt: '2026-12-13T00:00:00.000Z',
              },
            },
          ],
        }),
      ),
    );
    expect(await screen.findByText('Basic checkmates')).toBeTruthy();
    expect(screen.getByText('✓ Mastered')).toBeTruthy();
  });

  it('shows a lesson with its explanation and tasks', async () => {
    at(
      '/academy/basic-mates',
      vi.fn(async () => json(LESSON)),
    );
    expect(await screen.findByText('Checkmate needs two things.')).toBeTruthy();
    expect(screen.getByText('Mate in one.')).toBeTruthy();
    expect(screen.getByText('Answer every mastery question to finish the lesson.')).toBeTruthy();
  });

  it('takes back a wrong move without revealing, and shows the solution on request', async () => {
    const calls: { moves: string[]; reveal: boolean }[] = [];
    at(
      '/academy/basic-mates',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!url.endsWith('/check')) return json(LESSON);
        const body = JSON.parse(String(init!.body)) as { moves: string[]; reveal: boolean };
        calls.push(body);
        if (body.reveal)
          return json({
            status: 'revealed',
            reply: null,
            explanation: 'The back rank is empty.',
            solutionSan: ['Ra8#'],
          });
        return json({ status: 'wrong', reply: null, explanation: null, solutionSan: null });
      }),
    );
    const playable = (await screen.findAllByText('play g1h1')).filter(
      (b) => !(b as HTMLButtonElement).disabled,
    );
    fireEvent.click(playable[0]!);
    expect(await screen.findByText('Not the move. Try again.')).toBeTruthy();
    expect(screen.queryByText(/Solution:/)).toBeNull();
    fireEvent.click(screen.getAllByText('Show solution')[0]!);
    expect(await screen.findByText('Here is the solution')).toBeTruthy();
    expect(screen.getByText(/Solution: Ra8#/)).toBeTruthy();
    expect(calls.at(-1)).toMatchObject({ reveal: true });
  });
});
