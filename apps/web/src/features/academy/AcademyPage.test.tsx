import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AcademyPage, LessonPage } from './AcademyPage';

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
      vi.fn(async () =>
        json({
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
        }),
      ),
    );
    expect(await screen.findByText('Checkmate needs two things.')).toBeTruthy();
    expect(screen.getByText('Mate in one.')).toBeTruthy();
    expect(screen.getByText('Answer every mastery question to finish the lesson.')).toBeTruthy();
  });
});
