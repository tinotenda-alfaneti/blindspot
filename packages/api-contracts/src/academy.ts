import { z } from 'zod';

const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Invalid move');

export const AcademyTaskFile = z.object({
  fen: z.string(),
  prompt: z.string().min(1),
  goal: z.enum(['mate', 'win_material', 'best']),
  solution: z.array(Uci).min(1),
  accept: z.array(Uci).optional(),
  minGain: z.number().positive().optional(),
  explanation: z.string().min(1),
});

/** The format of a lesson file in content/academy/. */
export const LessonFile = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  version: z.number().int().positive(),
  order: z.number().int(),
  title: z.string().min(1),
  topic: z.enum(['opening', 'tactics', 'checkmate', 'endgame', 'strategy', 'calculation']),
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  objective: z.string().min(1),
  explanation: z.array(z.string().min(1)).min(1),
  illustration: z.object({ fen: z.string(), caption: z.string() }),
  commonMistakes: z.array(z.string()).min(1),
  exercises: z.array(AcademyTaskFile).min(1),
  mastery: z.array(AcademyTaskFile).min(1),
});
export type LessonFile = z.infer<typeof LessonFile>;

export const LessonProgress = z.object({
  version: z.number().int(),
  exercisesDone: z.number().int(),
  masteryCorrect: z.number().int(),
  masteryTotal: z.number().int(),
  completedAt: z.string().nullable(),
});
export type LessonProgress = z.infer<typeof LessonProgress>;

export const LessonSummary = z.object({
  id: z.string(),
  title: z.string(),
  topic: z.string(),
  level: z.string(),
  objective: z.string(),
  exercises: z.number().int(),
  mastery: z.number().int(),
  progress: LessonProgress.nullable(),
});
export const LessonList = z.object({ lessons: z.array(LessonSummary) });
export type LessonList = z.infer<typeof LessonList>;

/** A task as served to the learner: no solution. */
export const TaskDto = z.object({
  fen: z.string(),
  prompt: z.string(),
  goal: z.enum(['mate', 'win_material', 'best']),
  /** How many moves the learner has to find. */
  moves: z.number().int(),
});
export type TaskDto = z.infer<typeof TaskDto>;

export const LessonDto = LessonFile.omit({ exercises: true, mastery: true }).extend({
  exercises: z.array(TaskDto),
  mastery: z.array(TaskDto),
  progress: LessonProgress.nullable(),
});
export type LessonDto = z.infer<typeof LessonDto>;

export const Section = z.enum(['exercises', 'mastery']);
export type Section = z.infer<typeof Section>;

export const CheckRequest = z.object({
  section: Section,
  index: z.number().int().min(0),
  /** The player's moves so far (may be empty when asking for the solution). */
  moves: z.array(Uci).max(20),
  /** Give up and get the solution. */
  reveal: z.boolean().default(false),
});
export type CheckRequest = z.infer<typeof CheckRequest>;

export const CheckResponse = z.object({
  status: z.enum(['continue', 'solved', 'wrong', 'revealed']),
  reply: z.object({ uci: z.string(), san: z.string() }).nullable(),
  /** Shown once the task is solved or the solution is asked for; never on a wrong move. */
  explanation: z.string().nullable(),
  solutionSan: z.array(z.string()).nullable(),
});
export type CheckResponse = z.infer<typeof CheckResponse>;

export const ProgressRequest = z.object({
  exercisesDone: z.number().int().min(0),
  masteryCorrect: z.number().int().min(0),
  masteryTotal: z.number().int().min(0),
});
export type ProgressRequest = z.infer<typeof ProgressRequest>;
