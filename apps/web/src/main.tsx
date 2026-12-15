import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { GamePage } from './features/games/GamePage';
import { GamesPage } from './features/games/GamesPage';
import { ProgressPage } from './features/progress/ProgressPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TrainingPage } from './features/training/TrainingPage';
import { CctvPage } from './features/cctv/CctvPage';
import { RepertoirePage } from './features/repertoire/RepertoirePage';
import { LearnPage } from './features/learn/LearnPage';
import { PlanPage } from './features/plan/PlanPage';
import { PuzzlesPage } from './features/puzzles/PuzzlesPage';
import { PlayoutPage } from './features/playout/PlayoutPage';
import { StudyPage } from './features/study/StudyPage';
import '@fontsource-variable/lexend';
import './styles.css';

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/games', element: <GamesPage /> },
      { path: '/games/:id', element: <GamePage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/training', element: <TrainingPage /> },
      { path: '/cctv', element: <CctvPage /> },
      { path: '/repertoire', element: <RepertoirePage /> },
      { path: '/learn', element: <LearnPage /> },
      { path: '/progress', element: <ProgressPage /> },
      { path: '/plan', element: <PlanPage /> },
      { path: '/puzzles', element: <PuzzlesPage /> },
      { path: '/playout', element: <PlayoutPage /> },
      { path: '/study', element: <StudyPage /> },
    ],
  },
]);

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
