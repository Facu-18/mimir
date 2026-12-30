import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: { access_token?: string; error?: string }) => void;
  error_callback?: (error: { type: string }) => void;
}

let googleClientId: string | null;
let googleResponse: () => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let initTokenClient: ReturnType<typeof vi.fn<(config: TokenClientConfig) => { requestAccessToken: () => void }>>;
let requestAccessToken: ReturnType<typeof vi.fn<() => void>>;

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
  requestAccessToken = vi.fn<() => void>();
  initTokenClient = vi.fn((_config: TokenClientConfig) => ({ requestAccessToken }));
  vi.stubGlobal('google', { accounts: { oauth2: { initTokenClient } } });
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

const googleButton = () => screen.findByRole('button', { name: 'Continue with Google' });

/** Clicks the button and returns the configuration the token client was created with. */
async function clickGoogle(): Promise<TokenClientConfig> {
  fireEvent.click(await googleButton());
  await waitFor(() => expect(initTokenClient).toHaveBeenCalled());
  return initTokenClient.mock.calls.at(-1)![0];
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
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });

  it('renders Mimir\'s own "Continue with Google" button with the G under an "or" divider', async () => {
    renderScreen(Screen, path);

    expect(await screen.findByText('or')).toBeInTheDocument();
    const button = await googleButton();
    expect(button).toBeEnabled();
    const image = button.querySelector('img');
    expect(image).toHaveAttribute('src', '/icons/google.svg');
    expect(image).toHaveAttribute('alt', '');
    expect(image).toHaveAttribute('width', '20');
    expect(image).toHaveAttribute('height', '20');
    expect(document.querySelector('iframe')).toBeNull();
    expect(initTokenClient).not.toHaveBeenCalled();
  });

  it('opens the token client with the client id and OpenID scopes, busy while the popup is open', async () => {
    renderScreen(Screen, path);
    const config = await clickGoogle();

    expect(config).toMatchObject({ client_id: 'client-123.apps.googleusercontent.com', scope: 'openid email profile' });
    expect(config.callback).toEqual(expect.any(Function));
    expect(config.error_callback).toEqual(expect.any(Function));
    expect(requestAccessToken).toHaveBeenCalledTimes(1);
    const button = await googleButton();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('posts the access token with the time zone, clears the cache and goes to the safe next', async () => {
    const client = renderScreen(Screen, `${path}?next=%2Fprojects%2Fp1%2Fboard`);
    const config = await clickGoogle();
    act(() => config.callback({ access_token: 'at' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects/p1/board'));
    expect(googleBodies()).toEqual([{ accessToken: 'at', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }]);
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toEqual({ user });
  });

  it('goes to / when there is no next', async () => {
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.callback({ access_token: 'at' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('treats a denied consent as cancelled: no request, no message, enabled again', async () => {
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.callback({ error: 'access_denied' }));

    await waitFor(async () => expect(await googleButton()).toBeEnabled());
    expect(await googleButton()).not.toHaveAttribute('aria-busy', 'true');
    expect(googleBodies()).toEqual([]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('treats a closed popup as cancelled: no request, no message, enabled again', async () => {
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.error_callback?.({ type: 'popup_closed' }));

    await waitFor(async () => expect(await googleButton()).toBeEnabled());
    expect(googleBodies()).toEqual([]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says no account uses the email on 403 SIGNUP_DISABLED', async () => {
    googleResponse = () => json(403, { error: { code: 'SIGNUP_DISABLED', message: 'Sign-up is disabled' } });
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.callback({ access_token: 'at' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No Mimir account uses this Google email.');
    expect(replace).not.toHaveBeenCalled();
    await waitFor(async () => expect(await googleButton()).toBeEnabled());
  });

  it('shows a generic Google error for any other failure', async () => {
    googleResponse = () =>
      json(401, { error: { code: 'INVALID_GOOGLE_CREDENTIAL', message: 'Invalid Google credential' } });
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.callback({ access_token: 'at' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign in with Google. Try again.');
  });

  it('shows the connection error when the API cannot be reached', async () => {
    googleResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    renderScreen(Screen, path);
    const config = await clickGoogle();
    act(() => config.callback({ access_token: 'at' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach Mimir. Check your connection and try again.',
    );
  });
});
