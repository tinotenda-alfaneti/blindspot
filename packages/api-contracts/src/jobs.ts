import { z } from 'zod';

/** pg-boss queue for full-game engine analysis. Shared by the API (producer) and worker (consumer). */
export const ANALYSE_GAME_QUEUE = 'analyse-game';
export const AnalyseGameJob = z.object({ analysisId: z.string() });
export type AnalyseGameJob = z.infer<typeof AnalyseGameJob>;

export const ANALYSE_QUEUE_OPTIONS = {
  retryLimit: 2,
  retryDelay: 30,
  expireInSeconds: 60 * 60,
} as const;
