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

/**
 * Auth calls whose own 401 is an answer, not an expired access token: they never refresh and
 * never report the session as gone. `GET /auth/me` is not one of them, so a reload after the
 * short-lived access token expired still refreshes instead of signing the user out.
 */
function isSessionCall(path: string): boolean {
  return path.startsWith('/auth/') && path !== '/auth/me';
}

/** The refresh in flight, shared by every request that got a 401 meanwhile. */
let refreshing: Promise<boolean> | null = null;

/** Web Lock name shared by every tab of the app. */
const REFRESH_LOCK = 'mimir-auth-refresh';

function postRefresh(): Promise<boolean> {
  return fetch(buildUrl('/auth/refresh'), { method: 'POST', headers: { Accept: 'application/json' } })
    .then((response) => response.ok)
    .catch(() => false);
}

/**
 * `POST /api/auth/refresh` once for all concurrent callers; true when the server issued new cookies.
 * Tabs share the refresh cookie, and the server treats a refresh token used twice as stolen (it
 * revokes the whole session). So the refresh runs inside a Web Lock: a second tab waits, and its
 * refresh then sends the cookie the first tab just rotated. Without Web Locks it runs unlocked.
 */
function refreshSession(): Promise<boolean> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  refreshing ??= (locks ? locks.request(REFRESH_LOCK, postRefresh) : postRefresh()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function notifyUnauthenticated(): void {
  for (const listener of unauthenticatedListeners) listener();
}

/**
 * Subscribes to "the session is gone": an API call (other than the auth calls themselves)
 * answering 401 UNAUTHENTICATED and the refresh failing too. Returns the unsubscribe function.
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

  const url = buildUrl(path, query);
  let response = await send(url, init);

  // An expired access token: refresh once (shared), then retry this request once.
  if (response.status === 401 && !isSessionCall(path) && (await isUnauthenticated(response))) {
    if (!(await refreshSession())) {
      notifyUnauthenticated();
      throw new ApiError(401, 'UNAUTHENTICATED', 'Log in to continue');
    }
    response = await send(url, init);
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => undefined);
  if (response.ok) return payload as T;

  if (isErrorBody(payload)) {
    const { code, message, details } = payload.error;
    // Still 401 after a successful refresh and retry: the session is unusable after all.
    if (response.status === 401 && code === 'UNAUTHENTICATED' && !isSessionCall(path)) notifyUnauthenticated();
    throw new ApiError(response.status, code, message, details);
  }
  throw new ApiError(response.status, 'HTTP_ERROR', `Request failed with status ${response.status}`);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Mimir API');
  }
}

/** Reads a 401's code from a clone, leaving the body for the caller to parse. */
async function isUnauthenticated(response: Response): Promise<boolean> {
  const payload: unknown = await response.clone().json().catch(() => undefined);
  return isErrorBody(payload) && payload.error.code === 'UNAUTHENTICATED';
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
