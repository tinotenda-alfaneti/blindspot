import type { FastifyInstance } from 'fastify';
import type { HealthResponse, ReadinessResponse } from '@blindspot/api-contracts';

export interface HealthProbe {
  ping(): Promise<void>;
  migration(): Promise<string | null>;
}

export async function healthRoutes(app: FastifyInstance, opts: { probe: HealthProbe }) {
  app.get('/health', async (): Promise<HealthResponse> => ({ status: 'ok' }));

  app.get('/health/ready', async (req, reply): Promise<ReadinessResponse> => {
    try {
      await opts.probe.ping();
      return { status: 'ready', database: 'up', migration: await opts.probe.migration() };
    } catch (err) {
      req.log.warn({ err }, 'readiness check failed');
      reply.code(503);
      return { status: 'unavailable', database: 'down', migration: null };
    }
  });
}
