import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { validateTask } from '@chesslab/chess-domain';
import { LessonFile } from '@chesslab/api-contracts';

export interface LoadResult {
  lessons: LessonFile[];
  /** Problems per file; lessons with problems are not served. */
  problems: { file: string; errors: string[] }[];
}

/** content/academy, found from the working directory (repo root, a workspace, or /app). */
export function findAcademyDir(explicit?: string): string | null {
  const candidates = explicit
    ? [explicit]
    : ['.', '..', '../..'].map((up) => resolve(process.cwd(), up, 'content/academy'));
  return candidates.find((d) => existsSync(d)) ?? null;
}

/** Read and validate every lesson file. Adding a lesson needs only a new JSON file. */
export async function loadLessons(dir: string | null): Promise<LoadResult> {
  if (!dir)
    return { lessons: [], problems: [{ file: '(none)', errors: ['content/academy not found'] }] };
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  const lessons: LessonFile[] = [];
  const problems: LoadResult['problems'] = [];
  const ids = new Set<string>();
  for (const file of files) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(join(dir, file), 'utf8'));
    } catch (e) {
      problems.push({ file, errors: [`invalid JSON: ${(e as Error).message}`] });
      continue;
    }
    const parsed = LessonFile.safeParse(raw);
    if (!parsed.success) {
      problems.push({
        file,
        errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      continue;
    }
    const lesson = parsed.data;
    const errors: string[] = [];
    if (ids.has(lesson.id)) errors.push(`duplicate lesson id ${lesson.id}`);
    for (const section of ['exercises', 'mastery'] as const) {
      lesson[section].forEach((t, i) => {
        for (const e of validateTask(t)) errors.push(`${section}[${i}]: ${e}`);
      });
    }
    for (const e of validateTask({
      fen: lesson.illustration.fen,
      prompt: 'illustration',
      goal: 'best',
      solution: [],
      explanation: 'illustration',
    }).filter((e) => e.startsWith('invalid FEN'))) {
      errors.push(`illustration: ${e}`);
    }
    if (errors.length) problems.push({ file, errors });
    else {
      ids.add(lesson.id);
      lessons.push(lesson);
    }
  }
  return { lessons: lessons.sort((a, b) => a.order - b.order), problems };
}
