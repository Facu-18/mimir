import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi, projectsApi } from './endpoints';
import { onUnauthenticated } from './http';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const unauthenticated = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Log in to continue' } });
const user = { id: 'u1', name: 'Facu', email: 'me@example.com', timezone: 'UTC', emailVerified: true };

/** A fetch stub where the access token is expired until a refresh succeeds. */
function stubSession({ refreshOk }: { refreshOk: boolean }) {
  let refreshed = false;
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url === '/api/auth/refresh') {
      expect(init?.method).toBe('POST');
      if (!refreshOk) return unauthenticated();
      refreshed = true;
      return json(200, { user });
    }
    if (!refreshed) return unauthenticated();
    if (url === '/api/auth/me') return json(200, { user });
    return json(200, { data: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
  const urls = () => fetchMock.mock.calls.map(([input]) => String(input));
  return { fetchMock, urls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('expired access token', () => {
  it('refreshes once on 401 UNAUTHENTICATED and retries the original request', async () => {
    const { urls } = stubSession({ refreshOk: true });
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);

    await expect(projectsApi.list()).resolves.toEqual([]);
    stop();

    expect(urls()).toEqual(['/api/projects', '/api/auth/refresh', '/api/projects']);
    expect(listener).not.toHaveBeenCalled();
  });

  it('shares one refresh between concurrent requests', async () => {
    const { urls } = stubSession({ refreshOk: true });

    await expect(Promise.all([projectsApi.list(), projectsApi.list(), projectsApi.list()])).resolves.toEqual([[], [], []]);

    expect(urls().filter((url) => url === '/api/auth/refresh')).toHaveLength(1);
    expect(urls().filter((url) => url === '/api/projects')).toHaveLength(6);
  });

  it('fires onUnauthenticated only when the refresh fails, and rejects', async () => {
    const { urls } = stubSession({ refreshOk: false });
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);

    await expect(projectsApi.list()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    stop();

    expect(urls()).toEqual(['/api/projects', '/api/auth/refresh']);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('retries the original request only once', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      String(input) === '/api/auth/refresh' ? json(200, { user }) : unauthenticated(),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(projectsApi.list()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual(['/api/projects', '/api/auth/refresh', '/api/projects']);
  });

  it('never refreshes for the auth calls whose 401 is an answer', async () => {
    const { urls } = stubSession({ refreshOk: true });

    await expect(authApi.login({ email: 'me@example.com', password: 'x' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(authApi.logout()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(authApi.verifyEmail('t')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    expect(urls()).not.toContain('/api/auth/refresh');
  });

  it('never refreshes or reports the session gone for forgot-password and reset-password', async () => {
    const { urls } = stubSession({ refreshOk: true });
    const listener = vi.fn();
    const unsubscribe = onUnauthenticated(listener);

    await expect(authApi.forgotPassword('me@example.com')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(authApi.resetPassword({ token: 't', password: 'correct horse battery' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    unsubscribe();

    expect(urls()).toEqual(['/api/auth/forgot-password', '/api/auth/reset-password']);
    expect(listener).not.toHaveBeenCalled();
  });

  it('never refreshes or reports the session gone for a rejected Google sign-in', async () => {
    const { urls } = stubSession({ refreshOk: true });
    const listener = vi.fn();
    const unsubscribe = onUnauthenticated(listener);

    await expect(authApi.google({ accessToken: 'x', timezone: 'UTC' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    unsubscribe();

    expect(urls()).toEqual(['/api/auth/google']);
    expect(listener).not.toHaveBeenCalled();
  });

  it('refreshes for GET /api/auth/me, so a reload after the access token expired keeps the session', async () => {
    const { urls } = stubSession({ refreshOk: true });

    await expect(authApi.me()).resolves.toEqual({ user });

    expect(urls()).toEqual(['/api/auth/me', '/api/auth/refresh', '/api/auth/me']);
  });
});

describe('refresh across browser tabs', () => {
  it('runs the refresh inside a Web Lock shared by every tab, so two tabs never rotate the same token', async () => {
    const { urls } = stubSession({ refreshOk: true });
    const order: string[] = [];
    const request = vi.fn(async (name: string, callback: () => Promise<unknown>) => {
      order.push(`lock:${name}`);
      const result = await callback();
      order.push('unlock');
      return result;
    });
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });

    await expect(projectsApi.list()).resolves.toEqual([]);

    expect(request).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['lock:mimir-auth-refresh', 'unlock']);
    expect(urls()).toEqual(['/api/projects', '/api/auth/refresh', '/api/projects']);
  });
});
