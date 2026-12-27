import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginHref, safeNextPath } from './auth-redirect';
import { authApi, projectsApi } from './endpoints';
import { ApiError, onUnauthenticated } from './http';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const unauthenticated = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Log in to continue' } });
const user = { id: 'u1', name: 'Facu', email: 'me@example.com', timezone: 'America/Argentina/Buenos_Aires' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('authApi', () => {
  it('logs in with POST /api/auth/login and returns the user', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(json(200, { user })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(authApi.login({ email: 'me@example.com', password: 'correct horse' })).resolves.toEqual({ user });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/auth/login');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'me@example.com', password: 'correct horse' });
  });

  it('logs out with POST /api/auth/logout (204) and reads the session from GET /api/auth/me', async () => {
    const fetchMock = vi.fn<typeof fetch>((input) =>
      Promise.resolve(String(input) === '/api/auth/me' ? json(200, { user }) : new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(authApi.logout()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/logout');
    await expect(authApi.me()).resolves.toEqual({ user });
  });
});

describe('401 UNAUTHENTICATED notification', () => {
  it('notifies listeners when any API call answers 401 UNAUTHENTICATED, and still rejects', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(() => Promise.resolve(unauthenticated())));
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);

    await expect(projectsApi.list()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    await expect(authApi.me()).rejects.toBeInstanceOf(ApiError);
    stop();
    await expect(projectsApi.list()).rejects.toBeInstanceOf(ApiError);

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('does not notify for the login and logout calls themselves', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(() => Promise.resolve(unauthenticated())));
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);

    await expect(authApi.login({ email: 'a@b.c', password: 'x' })).rejects.toBeInstanceOf(ApiError);
    await expect(authApi.logout()).rejects.toBeInstanceOf(ApiError);
    stop();

    expect(listener).not.toHaveBeenCalled();
  });

  it('does not notify for a wrong password (401 INVALID_CREDENTIALS)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => Promise.resolve(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong' } }))),
    );
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);

    await expect(projectsApi.list()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    stop();

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/board', '/board'],
    ['/projects/p1/note?x=1#top', '/projects/p1/note?x=1#top'],
  ])('keeps the same-origin path %s', (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });

  it.each([null, '', 'board', '//evil.example/board', '/\\evil.example', 'https://evil.example/', 'javascript:alert(1)', '/login', '/login?next=/board', '/.//evil.example', '/a/..//evil.example/x', '/%2e//evil.example'])(
    'falls back to / for %s',
    (next) => {
      expect(safeNextPath(next)).toBe('/');
    },
  );
});

describe('loginHref', () => {
  it('carries the current path and search as next', () => {
    expect(loginHref('/projects/p1/board', '?month=2026-12')).toBe('/login?next=%2Fprojects%2Fp1%2Fboard%3Fmonth%3D2026-12');
  });

  it('omits next for the home page and for /login itself', () => {
    expect(loginHref('/', '')).toBe('/login');
    expect(loginHref('/login', '?next=/board')).toBe('/login');
  });
});
