import { describe, expect, it } from 'vitest';
import { ReadinessResponse } from '../src/health.js';

describe('ReadinessResponse', () => {
  it('accepts a ready payload', () => {
    const v = { status: 'ready', database: 'up', migration: '0001_init' };
    expect(ReadinessResponse.parse(v)).toEqual(v);
  });
  it('rejects unknown status', () => {
    expect(() =>
      ReadinessResponse.parse({ status: 'meh', database: 'up', migration: null }),
    ).toThrow();
  });
});
