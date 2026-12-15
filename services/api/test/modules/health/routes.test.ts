import { describe, expect, it } from 'vitest';
import { buildApp } from '../../../src/app.js';

describe('health routes', () => {
  it('GET /api/v1/health is ok', async () => {
    const app = await buildApp({ probe: { ping: async () => {}, migration: async () => null } });
    const res = await app.inject('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('readiness reports migration when db is up', async () => {
    const app = await buildApp({
      probe: { ping: async () => {}, migration: async () => '0001_init' },
    });
    const res = await app.inject('/api/v1/health/ready');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ready', database: 'up', migration: '0001_init' });
  });

  it('readiness returns 503 when db is down', async () => {
    const app = await buildApp({
      probe: {
        ping: async () => {
          throw new Error('connection refused');
        },
        migration: async () => null,
      },
    });
    const res = await app.inject('/api/v1/health/ready');
    expect(res.statusCode).toBe(503);
    expect(res.json().database).toBe('down');
  });

  it('unknown routes return the error envelope', async () => {
    const app = await buildApp({ probe: { ping: async () => {}, migration: async () => null } });
    const res = await app.inject('/api/v1/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});
