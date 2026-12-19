import type { z } from 'zod';
import {
  AnalyseResponse,
  AnalyticsOverview,
  AnalysisResponse,
  AttemptResponse,
  type AttemptRequest,
  PuzzleCheckResponse,
  PuzzleHintResponse,
  ErrorResponse,
  GameDetail,
  GameList,
  HistoryResponse,
  HealthResponse,
  ImportResponse,
  NextExerciseResponse,
  ExerciseDto,
  ExerciseListResponse,
  LichessPracticeResponse,
  ReadinessResponse,
  Settings,
  SyncResponse,
  SyncStatus,
  type SyncSource,
  SelfReviewResponse,
  type SelfReviewMarkDto,
  TimeResponse,
  InsightsResponse,
} from '@blindspot/api-contracts';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function request<S extends z.ZodTypeAny>(
  path: string,
  schema: S,
  init?: RequestInit,
  okStatuses: number[] = [],
): Promise<z.infer<S>> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init.headers } : init?.headers,
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok && !okStatuses.includes(res.status)) {
    const err = ErrorResponse.safeParse(body);
    throw err.success
      ? new ApiError(res.status, err.data.error.code, err.data.error.message)
      : new ApiError(res.status, 'HTTP_ERROR', `Request failed with ${res.status}`);
  }
  return schema.parse(body);
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

export const api = {
  health: () => request('/health', HealthResponse),
  // 503 still carries a valid readiness body describing what is down.
  readiness: () => request('/health/ready', ReadinessResponse, undefined, [503]),
  importPgn: (pgn: string) => request('/games/import', ImportResponse, json('POST', { pgn })),
  games: (limit = 50, offset = 0) => request(`/games?limit=${limit}&offset=${offset}`, GameList),
  game: (id: string) => request(`/games/${id}`, GameDetail),
  analyse: (id: string) => request(`/games/${id}/analyse`, AnalyseResponse, { method: 'POST' }),
  analysis: (id: string) => request(`/games/${id}/analysis`, AnalysisResponse),
  trainingNext: () => request('/training/next', NextExerciseResponse),
  trainingExercises: () => request('/training/exercises', ExerciseListResponse),
  trainingExercise: (id: string) => request(`/training/exercises/${id}`, ExerciseDto),
  lichessPractice: () => request('/training/lichess', LichessPracticeResponse),
  submitAttempt: (a: AttemptRequest) =>
    request('/training/attempts', AttemptResponse, json('POST', a)),
  puzzleCheck: (id: string, moves: string[]) =>
    request(`/training/exercises/${id}/check`, PuzzleCheckResponse, json('POST', { moves })),
  puzzleHint: (id: string, done: number, level: number) =>
    request(`/training/exercises/${id}/hint?done=${done}&level=${level}`, PuzzleHintResponse),
  trainingHistory: (limit = 50) => request(`/training/history?limit=${limit}`, HistoryResponse),
  overview: () => request('/analytics/overview', AnalyticsOverview),
  settings: () => request('/settings', Settings),
  saveSettings: (s: Settings) => request('/settings', Settings, json('PUT', s)),
  syncStatus: () => request('/sync/status', SyncStatus),
  sync: (source: SyncSource) => request(`/sync/${source}`, SyncResponse, { method: 'POST' }),

  selfReview: (gameId: string) => request(`/games/${gameId}/review`, SelfReviewResponse),
  saveSelfReview: (gameId: string, marks: SelfReviewMarkDto[]) =>
    request(`/games/${gameId}/review`, SelfReviewResponse, json('PUT', { marks })),
  submitSelfReview: (gameId: string, marks: SelfReviewMarkDto[]) =>
    request(`/games/${gameId}/review/submit`, SelfReviewResponse, json('POST', { marks })),

  timeUse: () => request('/analytics/time', TimeResponse),
  insights: () => request('/analytics/insights', InsightsResponse),
};
