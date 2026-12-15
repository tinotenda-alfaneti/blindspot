import { PgBoss } from 'pg-boss';
import { ANALYSE_GAME_QUEUE, ANALYSE_QUEUE_OPTIONS } from '@blindspot/api-contracts';

/** Minimal producer interface so routes can be tested without pg-boss. */
export interface JobQueue {
  enqueueAnalysis(analysisId: string): Promise<void>;
}

export async function createPgBossQueue(connectionString: string, onError: (e: Error) => void) {
  const boss = new PgBoss(connectionString);
  boss.on('error', onError);
  await boss.start();
  if (!(await boss.getQueue(ANALYSE_GAME_QUEUE))) {
    await boss.createQueue(ANALYSE_GAME_QUEUE, ANALYSE_QUEUE_OPTIONS);
  }
  const queue: JobQueue = {
    enqueueAnalysis: async (analysisId) => {
      await boss.send(ANALYSE_GAME_QUEUE, { analysisId });
    },
  };
  return { queue, stop: () => boss.stop({ graceful: true, timeout: 5_000 }) };
}
