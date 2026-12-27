import type { ErrorBody } from './types';

/** Same-origin prefix; Next rewrites `/api/*` to the Express API (see next.config.ts). */
export const API_BASE = '/api';

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    /** The server's error code, or NETWORK_ERROR / HTTP_ERROR when it sent no error body. */
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The optimistic-concurrency rejection of a stale `baseRevision`. */
  get isRevisionConflict(): boolean {
    return this.code === 'REVISION_CONFLICT';
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

type UnauthenticatedListener = () => void;
const unauthenticatedListeners = new Set<UnauthenticatedListener>();

/** Calls whose own 401 is an answer, not an expired session. */
const SESSION_CALLS = new Set(['/auth/login', '/auth/logout']);

/**
 * Subscribes to "the session is gone": any API call except login and logout answering
 * 401 UNAUTHENTICATED. Returns the unsubscribe function.
 */
export function onUnauthenticated(listener: UnauthenticatedListener): () => void {
  unauthenticatedListeners.add(listener);
  return () => {
    unauthenticatedListeners.delete(listener);
  };
}

export type Query = Record<string, string | number | boolean | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, String(value));
  }
  const search = params.toString();
  return `${API_BASE}${path}${search ? `?${search}` : ''}`;
}

/** Performs one API call and maps every failure to an ApiError. A 204 resolves to undefined. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (signal) init.signal = signal;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Mimir API');
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => undefined);
  if (response.ok) return payload as T;

  if (isErrorBody(payload)) {
    const { code, message, details } = payload.error;
    if (response.status === 401 && code === 'UNAUTHENTICATED' && !SESSION_CALLS.has(path)) {
      for (const listener of unauthenticatedListeners) listener();
    }
    throw new ApiError(response.status, code, message, details);
  }
  throw new ApiError(response.status, 'HTTP_ERROR', `Request failed with status ${response.status}`);
}

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const { error } = value;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
