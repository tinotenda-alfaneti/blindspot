import { z } from 'zod';
import {
  AnalyseAllResponse,
  AnalyseResponse,
  AnalyticsOverview,
  AnalysisResponse,
  AttemptResponse,
  CctvAttemptResponse,
  PathwaysResponse,
  SetResourceStatusResponse,
  type ResourceStatus,
  DrillAttemptResponse,
  DrillNextResponse,
  RepertoireGamesResponse,
  RepertoireImportResponse,
  RepertoireMoveDto,
  RepertoireResponse,
  type AddRepertoireMoveRequest,
  type Color,
  type DrillAttemptRequest,
  CctvNextResponse,
  type CctvAttemptRequest,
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
  LichessPracticeResponse,
  ReadinessResponse,
  Settings,
  SyncResponse,
  SyncStatus,
  type SyncSource,
  PuzzleStatusResponse,
  PuzzleNextResponse,
  PuzzleAttemptResponse,
  type PuzzleAttemptRequest,
  type PuzzleMode,
  PlayoutListResponse,
  PlayoutMoveResponse,
  type PlayoutMoveRequest,
  type PlayoutFinishRequest,
  SelfReviewResponse,
  type SelfReviewMarkDto,
  PlanResponse,
  type PlanTargetsPatch,
  type LogActivityRequest,
  GuessListResponse,
  GuessGameDto,
  GuessGameDetail,
  type CreateGuessGameRequest,
  RatingResponse,
  TimeResponse,
} from '@chesslab/api-contracts';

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
  analyseAll: () => request('/games/analyse-all', AnalyseAllResponse, { method: 'POST' }),
  analysis: (id: string) => request(`/games/${id}/analysis`, AnalysisResponse),
  trainingNext: () => request('/training/next', NextExerciseResponse),
  lichessPractice: () => request('/training/lichess', LichessPracticeResponse),
  submitAttempt: (a: AttemptRequest) =>
    request('/training/attempts', AttemptResponse, json('POST', a)),
  puzzleCheck: (id: string, moves: string[]) =>
    request(`/training/exercises/${id}/check`, PuzzleCheckResponse, json('POST', { moves })),
  puzzleHint: (id: string, done: number) =>
    request(`/training/exercises/${id}/hint?done=${done}`, PuzzleHintResponse),
  trainingHistory: (limit = 50) => request(`/training/history?limit=${limit}`, HistoryResponse),
  overview: () => request('/analytics/overview', AnalyticsOverview),
  settings: () => request('/settings', Settings),
  saveSettings: (s: Settings) => request('/settings', Settings, json('PUT', s)),
  cctvNext: () => request('/cctv/next', CctvNextResponse),
  cctvAttempt: (a: CctvAttemptRequest) =>
    request('/cctv/attempts', CctvAttemptResponse, json('POST', a)),
  repertoire: (color: Color) => request(`/repertoire?color=${color}`, RepertoireResponse),
  addRepertoireMove: (m: AddRepertoireMoveRequest) =>
    request('/repertoire/moves', RepertoireMoveDto, json('POST', m)),
  updateRepertoireMove: (id: string, comment: string) =>
    request(`/repertoire/moves/${id}`, RepertoireMoveDto, json('PATCH', { comment })),
  deleteRepertoireMove: (id: string) =>
    request(`/repertoire/moves/${id}`, z.unknown(), { method: 'DELETE' }),
  importRepertoire: (color: Color, pgn: string) =>
    request('/repertoire/import', RepertoireImportResponse, json('POST', { color, pgn })),
  drillNext: (color: Color) => request(`/repertoire/drill/next?color=${color}`, DrillNextResponse),
  drillAttempt: (a: DrillAttemptRequest) =>
    request('/repertoire/drill', DrillAttemptResponse, json('POST', a)),
  repertoireGames: (color: Color) =>
    request(`/repertoire/games?color=${color}`, RepertoireGamesResponse),
  pathways: () => request('/pathways', PathwaysResponse),
  setResourceStatus: (id: string, status: ResourceStatus | null) =>
    request(`/pathways/resources/${id}`, SetResourceStatusResponse, json('PUT', { status })),
  syncStatus: () => request('/sync/status', SyncStatus),
  sync: (source: SyncSource) => request(`/sync/${source}`, SyncResponse, { method: 'POST' }),

  puzzles: () => request('/puzzles', PuzzleStatusResponse),
  puzzleNext: (mode: PuzzleMode, setId?: string) =>
    request(`/puzzles/next?mode=${mode}${setId ? `&setId=${setId}` : ''}`, PuzzleNextResponse),
  libraryCheck: (id: string, moves: string[]) =>
    request(`/puzzles/${id}/check`, PuzzleCheckResponse, json('POST', { moves })),
  libraryHint: (id: string, done: number) =>
    request(`/puzzles/${id}/hint?done=${done}`, PuzzleHintResponse),
  puzzleAttempt: (a: PuzzleAttemptRequest) =>
    request('/puzzles/attempts', PuzzleAttemptResponse, json('POST', a)),
  createWoodpecker: (size: number, name?: string) =>
    request(
      '/puzzles/woodpecker',
      z.object({ id: z.string(), size: z.number() }),
      json('POST', { size, name }),
    ),

  playouts: () => request('/playouts', PlayoutListResponse),
  playoutMove: (m: PlayoutMoveRequest) =>
    request('/playouts/move', PlayoutMoveResponse, json('POST', m)),
  playoutFinish: (f: PlayoutFinishRequest) =>
    request('/playouts', z.object({ id: z.string() }), json('POST', f)),

  selfReview: (gameId: string) => request(`/games/${gameId}/review`, SelfReviewResponse),
  saveSelfReview: (gameId: string, marks: SelfReviewMarkDto[]) =>
    request(`/games/${gameId}/review`, SelfReviewResponse, json('PUT', { marks })),
  submitSelfReview: (gameId: string, marks: SelfReviewMarkDto[]) =>
    request(`/games/${gameId}/review/submit`, SelfReviewResponse, json('POST', { marks })),

  plan: () => request('/plan', PlanResponse),
  savePlanTargets: (t: PlanTargetsPatch) => request('/plan/targets', z.unknown(), json('PUT', t)),
  logActivity: (a: LogActivityRequest) =>
    request('/plan/log', z.object({ id: z.string() }), json('POST', a)),
  deleteActivity: (id: string) => request(`/plan/log/${id}`, z.unknown(), { method: 'DELETE' }),

  studyGames: () => request('/study', GuessListResponse),
  studyGame: (id: string) => request(`/study/${id}`, GuessGameDetail),
  createStudyGame: (g: CreateGuessGameRequest) => request('/study', GuessGameDto, json('POST', g)),
  studyResult: (id: string, matched: number) =>
    request(`/study/${id}/result`, GuessGameDto, json('POST', { matched })),
  deleteStudyGame: (id: string) => request(`/study/${id}`, z.unknown(), { method: 'DELETE' }),

  rating: () => request('/analytics/rating', RatingResponse),
  timeUse: () => request('/analytics/time', TimeResponse),
};
