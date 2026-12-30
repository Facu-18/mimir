import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/api/query-keys';
import { LoginScreen } from './LoginScreen';
import { SignupScreen } from './SignupScreen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/login',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Ada', email: 'ada@example.com', timezone: 'UTC', emailVerified: true };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let googleClientId: string | null;
let googleResponse: () => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let initialize: ReturnType<typeof vi.fn>;
let renderButton: ReturnType<typeof vi.fn>;

beforeEach(() => {
  replace.mockClear();
  googleClientId = 'client-123.apps.googleusercontent.com';
  googleResponse = () => json(200, { user });
  fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === '/api/auth/options') return json(200, { signupEnabled: true, googleClientId });
    if (url === '/api/auth/google') return googleResponse();
    return json(500, { error: { code: 'UNEXPECTED', message: url } });
  });
  vi.stubGlobal('fetch', fetchMock);
  initialize = vi.fn();
  renderButton = vi.fn();
  vi.stubGlobal('google', { accounts: { id: { initialize, renderButton } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function renderScreen(Screen: ComponentType, path = '/login') {
  window.history.replaceState(null, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.projects.list(), [{ id: 'previous-user-project' }]);
  render(
    <QueryClientProvider client={client}>
      <Screen />
    </QueryClientProvider>,
  );
  return client;
}

/** The `callback` GIS was initialized with, once the button rendered. */
async function credentialCallback(): Promise<(response: { credential: string }) => void> {
  await waitFor(() => expect(initialize).toHaveBeenCalled());
  const config = initialize.mock.calls.at(-1)?.[0] as { callback: (response: { credential: string }) => void };
  return config.callback;
}

function googleBodies() {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === '/api/auth/google')
    .map(([, init]) => JSON.parse(String(init?.body)) as unknown);
}

describe.each([
  ['/login', LoginScreen],
  ['/signup', SignupScreen],
] as const)('Google sign-in on %s', (path, Screen) => {
  it('shows no Google button and no "or" divider when Google sign-in is off', async () => {
    googleClientId = null;
    renderScreen(Screen, path);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/options', expect.anything()));
    await new Promise((done) => setTimeout(done, 0));

    expect(screen.queryByText('or')).not.toBeInTheDocument();
    expect(screen.queryByTestId('google-sign-in')).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it('renders the official pill "Continue with Google" button under an "or" divider', async () => {
    renderScreen(Screen, path);

    expect(await screen.findByText('or')).toBeInTheDocument();
    const container = await screen.findByTestId('google-sign-in');
    await waitFor(() => expect(renderButton).toHaveBeenCalled());
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'client-123.apps.googleusercontent.com', ux_mode: 'popup' }),
    );
    expect(renderButton).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ type: 'standard', size: 'large', text: 'continue_with', shape: 'pill', theme: 'filled_black' }),
    );
  });

  it('posts the credential with the time zone, clears the cache and goes to the safe next', async () => {
    const client = renderScreen(Screen, `${path}?next=%2Fprojects%2Fp1%2Fboard`);
    const callback = await credentialCallback();
    act(() => callback({ credential: 'x' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects/p1/board'));
    expect(googleBodies()).toEqual([{ credential: 'x', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }]);
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toEqual({ user });
  });

  it('goes to / when there is no next', async () => {
    renderScreen(Screen, path);
    const callback = await credentialCallback();
    act(() => callback({ credential: 'x' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('says no account uses the email on 403 SIGNUP_DISABLED', async () => {
    googleResponse = () => json(403, { error: { code: 'SIGNUP_DISABLED', message: 'Sign-up is disabled' } });
    renderScreen(Screen, path);
    const callback = await credentialCallback();
    act(() => callback({ credential: 'x' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No Mimir account uses this Google email.');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows a generic Google error for any other failure', async () => {
    googleResponse = () =>
      json(401, { error: { code: 'INVALID_GOOGLE_CREDENTIAL', message: 'Invalid Google credential' } });
    renderScreen(Screen, path);
    const callback = await credentialCallback();
    act(() => callback({ credential: 'x' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign in with Google. Try again.');
  });

  it('shows the connection error when the API cannot be reached', async () => {
    googleResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    renderScreen(Screen, path);
    const callback = await credentialCallback();
    act(() => callback({ credential: 'x' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach Mimir. Check your connection and try again.',
    );
  });
});
