import { z } from 'zod';
import { ErrorResponse, HealthResponse, ReadinessResponse } from '@chesslab/api-contracts';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function request<S extends z.ZodTypeAny>(
  path: string,
  schema: S,
  init?: RequestInit,
  okStatuses: number[] = [],
): Promise<z.infer<S>> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok && !okStatuses.includes(res.status)) {
    const err = ErrorResponse.safeParse(body);
    throw err.success
      ? new ApiError(res.status, err.data.error.code, err.data.error.message)
      : new ApiError(res.status, 'HTTP_ERROR', `Request failed with ${res.status}`);
  }
  return schema.parse(body);
}

export const api = {
  health: () => request('/health', HealthResponse),
  // 503 still carries a valid readiness body describing what is down.
  readiness: () => request('/health/ready', ReadinessResponse, undefined, [503]),
};
