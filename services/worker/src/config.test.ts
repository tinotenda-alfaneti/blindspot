import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('worker config', () => {
  it('defaults engine settings', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://u:p@localhost/db' });
    expect(c.ENGINE_CONCURRENCY).toBe(2);
    expect(c.ENGINE_THREADS).toBe(1);
  });
});
