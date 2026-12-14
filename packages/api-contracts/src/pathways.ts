import { z } from 'zod';

export const LearningNeedKey = z.enum([
  'hanging_pieces',
  'threat_recognition',
  'tactics',
  'checkmates',
  'endgames',
  'converting',
]);
export type LearningNeedKey = z.infer<typeof LearningNeedKey>;

/** One entry of content/resources.json. */
export const ResourceFile = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  /** External https URL, or an internal ChessLab path such as /academy/blunder-check. */
  url: z.string().min(1),
  source: z.enum(['official', 'community', 'chesslab']),
  topic: z.string().min(1),
  subtopic: z.string().optional(),
  needs: z.array(LearningNeedKey).min(1),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
  prerequisites: z.array(z.string()).default([]),
  type: z.enum(['lesson', 'practice', 'puzzles', 'study', 'video', 'article']),
  /** Why it helps and what to take from it, shown with the recommendation. */
  why: z.string().min(1),
  learn: z.string().min(1),
  /** ISO date the URL was last checked; required for external resources. */
  lastVerified: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  /** fetch: the page answered 200. source: the path was confirmed in the site's open-source code. */
  verifiedBy: z.enum(['fetch', 'source']).optional(),
});
export type ResourceFile = z.infer<typeof ResourceFile>;
export const ResourceCatalogue = z.array(ResourceFile);

export const ResourceStatus = z.enum(['started', 'completed', 'not_useful']);
export type ResourceStatus = z.infer<typeof ResourceStatus>;

const Rate = z.object({
  games: z.number().int(),
  withNeed: z.number().int(),
  rate: z.number().nullable(),
});

export const LearningNeedDto = z.object({
  key: LearningNeedKey,
  label: z.string(),
  gamesWith: z.number().int(),
  ofGames: z.number().int(),
  /** Seen in at least 3 of the recent analysed games: a pattern, not a one-off. */
  persistent: z.boolean(),
  score: z.number(),
});
export type LearningNeedDto = z.infer<typeof LearningNeedDto>;

export const RecommendationDto = z.object({
  need: LearningNeedDto,
  resource: ResourceFile,
  status: ResourceStatus.nullable(),
  struggling: z.string(),
  practiseNext: z.string(),
  exercisesAvailable: z.number().int(),
});
export type RecommendationDto = z.infer<typeof RecommendationDto>;

export const TransferDto = z.object({
  resource: ResourceFile,
  completedAt: z.string(),
  before: Rate,
  after: Rate,
  exercisesAfter: z.object({ attempts: z.number().int(), accuracy: z.number().nullable() }),
});
export type TransferDto = z.infer<typeof TransferDto>;

export const PathwaysResponse = z.object({
  analysedGames: z.number().int(),
  needs: z.array(LearningNeedDto),
  recommendations: z.array(RecommendationDto),
  transfer: z.array(TransferDto),
  statuses: z.record(z.string(), ResourceStatus),
  catalogue: z.array(ResourceFile),
});
export type PathwaysResponse = z.infer<typeof PathwaysResponse>;

export const SetResourceStatusRequest = z.object({ status: ResourceStatus.nullable() });
export const SetResourceStatusResponse = z.object({
  status: ResourceStatus.nullable(),
  /** Exercises on the same concept made due now (when the resource was completed). */
  exercisesQueued: z.number().int(),
});
export type SetResourceStatusResponse = z.infer<typeof SetResourceStatusResponse>;
