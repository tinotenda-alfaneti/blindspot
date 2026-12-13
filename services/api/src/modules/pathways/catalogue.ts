import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ResourceCatalogue, type ResourceFile } from '@chesslab/api-contracts';

export function findResourcesFile(explicit?: string): string | null {
  const candidates = explicit
    ? [explicit]
    : ['.', '..', '../..'].map((up) => resolve(process.cwd(), up, 'content/resources.json'));
  return candidates.find((f) => existsSync(f)) ?? null;
}

/**
 * Load the catalogue. External resources are served only if they carry a verification date
 * (set by scripts/verify-resources.mjs); internal ones must point at an existing lesson.
 */
export async function loadCatalogue(
  file: string | null,
  lessonIds: string[],
): Promise<{ resources: ResourceFile[]; problems: string[] }> {
  if (!file) return { resources: [], problems: ['content/resources.json not found'] };
  const parsed = ResourceCatalogue.safeParse(JSON.parse(await readFile(file, 'utf8')));
  if (!parsed.success) {
    return {
      resources: [],
      problems: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }
  const problems: string[] = [];
  const ids = new Set<string>();
  const resources = parsed.data.filter((r) => {
    const fail = (why: string) => (problems.push(`${r.id}: ${why}`), false);
    if (ids.has(r.id)) return fail('duplicate id');
    ids.add(r.id);
    if (r.source === 'chesslab') {
      const lesson = /^\/academy\/([a-z0-9-]+)$/.exec(r.url)?.[1];
      if (!lesson || !lessonIds.includes(lesson)) return fail(`no such lesson ${r.url}`);
      return true;
    }
    if (!/^https:\/\//.test(r.url)) return fail('external URL must be https');
    if (!r.lastVerified) return fail('not verified');
    return true;
  });
  return { resources, problems };
}
