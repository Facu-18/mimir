import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeneralPane } from '@/features/settings/GeneralPane';
import { projectsApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/api/query-keys';
import { AuthGate } from './AuthGate';
import { UnauthenticatedRedirect } from './UnauthenticatedRedirect';

const replace = vi.fn();
let pathname = '/projects/p1/board';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Facu', email: 'me@example.com', timezone: 'UTC' };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
const unauthenticated = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Log in to continue' } });

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  replace.mockClear();
  pathname = '/projects/p1/board';
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function stub(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  fetchMock = vi.fn<typeof fetch>(async (input, init) => handler(String(input), init));
  vi.stubGlobal('fetch', fetchMock);
}

function renderWith(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UnauthenticatedRedirect />
      {children}
    </QueryClientProvider>,
  );
  return client;
}

describe('401 redirect', () => {
  it('sends the browser to /login with the current path and search as next', async () => {
    window.history.replaceState(null, '', '/projects/p1/board?month=2026-12');
    stub(() => unauthenticated());
    renderWith(null);

    await expect(projectsApi.list()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(projectsApi.list()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('/login?next=%2Fprojects%2Fp1%2Fboard%3Fmonth%3D2026-12');
  });

  it('does not redirect again when already on /login', async () => {
    pathname = '/login';
    window.history.replaceState(null, '', '/login?next=/board');
    stub(() => unauthenticated());
    renderWith(null);

    await expect(projectsApi.list()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('AuthGate', () => {
  it('shows a quiet loading state, not the app, until the session is known', async () => {
    let resolve: (response: Response) => void = () => undefined;
    stub(() => new Promise<Response>((done) => (resolve = done)));
    renderWith(<AuthGate>app content</AuthGate>);

    expect(screen.queryByText('app content')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    resolve(json(200, { user }));
    expect(await screen.findByText('app content')).toBeInTheDocument();
  });

  it('never shows the app to a signed-out user and redirects to /login', async () => {
    window.history.replaceState(null, '', '/projects/p1/board');
    stub(() => unauthenticated());
    renderWith(<AuthGate>app content</AuthGate>);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?next=%2Fprojects%2Fp1%2Fboard'));
    expect(screen.queryByText('app content')).not.toBeInTheDocument();
  });
});

describe('Settings › General account', () => {
  it('shows the signed-in email', async () => {
    stub((url) => (url === '/api/auth/me' ? json(200, { user }) : json(404, {})));
    renderWith(<GeneralPane />);

    expect(await screen.findByText('me@example.com')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Account' })).toBeInTheDocument();
  });

  it('logs out: calls the API, clears the cache, and goes to /login', async () => {
    let signedIn = true;
    stub((url) => {
      if (url === '/api/auth/logout') {
        signedIn = false;
        return new Response(null, { status: 204 });
      }
      return url === '/api/auth/me' && signedIn ? json(200, { user }) : unauthenticated();
    });
    const client = renderWith(<GeneralPane />);
    client.setQueryData(queryKeys.projects.list(), [{ id: 'p1' }]);

    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    // The 401s that follow the logout must not add a second trip with a `next`.
    await new Promise((done) => setTimeout(done, 20));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toBeUndefined();
  });
});
