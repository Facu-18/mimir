import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/api/query-keys';
import { LoginScreen } from './LoginScreen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/login',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Facu', email: 'me@example.com', timezone: 'UTC', emailVerified: true };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let loginResponse: () => Response | Promise<Response>;
let signupEnabled: boolean;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  replace.mockClear();
  loginResponse = () => json(200, { user });
  signupEnabled = false;
  fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === '/api/auth/options') return json(200, { signupEnabled });
    if (url === '/api/auth/resend-verification') return new Response(null, { status: 202 });
    return loginResponse();
  });
  vi.stubGlobal('fetch', fetchMock);
});

/** The calls to one endpoint, with their parsed JSON bodies. */
function callsTo(url: string) {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => ({ init, body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function renderLogin(path = '/login') {
  window.history.replaceState(null, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.projects.list(), [{ id: 'previous-user-project' }]);
  render(
    <QueryClientProvider client={client}>
      <LoginScreen />
    </QueryClientProvider>,
  );
  return client;
}

async function fillAndSubmit(password = 'correct horse battery') {
  const ui = userEvent.setup();
  await ui.type(screen.getByLabelText('Email'), 'me@example.com');
  await ui.type(screen.getByLabelText('Password'), `${password}{Enter}`);
  return ui;
}

describe('LoginScreen', () => {
  it('shows the Mimir mark, labeled fields with autocomplete, a Log in button, and no sign-up', () => {
    renderLogin();
    expect(screen.getByRole('heading', { level: 1, name: 'Log in to Mimir' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByText(/sign up|create account|register/i)).not.toBeInTheDocument();
  });

  it('logs in on Enter, clears the previous cache, stores the user, and goes to a safe next', async () => {
    const client = renderLogin('/login?next=%2Fprojects%2Fp1%2Fboard');
    await fillAndSubmit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/projects/p1/board'));
    expect(callsTo('/api/auth/login').map((call) => call.body)).toEqual([
      { email: 'me@example.com', password: 'correct horse battery' },
    ]);
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toEqual({ user });
  });

  it('goes to / when there is no next', async () => {
    renderLogin('/login');
    await fillAndSubmit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('falls back to / for an unsafe next', async () => {
    renderLogin('/login?next=%2F%2Fevil.example%2Fsteal');
    await fillAndSubmit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('shows the wrong-credentials error and stays on the page', async () => {
    loginResponse = () => json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    renderLogin();
    await fillAndSubmit('wrong password');

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('shows the too-many-attempts message on 429', async () => {
    loginResponse = () => json(429, { error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts' } });
    renderLogin();
    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Wait a few minutes and try again.');
  });

  it('shows a connection error when the API cannot be reached', async () => {
    loginResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    renderLogin();
    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach Mimir. Check your connection and try again.');
  });

  it('shows and hides the password with an eye icon button that keeps the typed value', async () => {
    renderLogin();
    const ui = userEvent.setup();
    const password = screen.getByLabelText('Password');
    await ui.type(password, 'secret value');

    const show = screen.getByRole('button', { name: 'Show password' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    expect(show).toHaveAttribute('title', 'Show password');
    expect(show.textContent).toBe('');
    expect(password).toHaveAttribute('type', 'password');

    await ui.click(show);
    const hide = screen.getByRole('button', { name: 'Hide password' });
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    expect(hide).toHaveAttribute('title', 'Hide password');
    expect(hide.textContent).toBe('');
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveValue('secret value');

    await ui.click(hide);
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveValue('secret value');
  });

  it('links to /forgot-password with "Forgot password?"', () => {
    renderLogin();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
  });

  it('links to /signup with "Create account" only when sign-up is enabled', async () => {
    signupEnabled = true;
    renderLogin();
    expect(await screen.findByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/signup');
  });

  it('shows no "Create account" link when sign-up is disabled', async () => {
    renderLogin();
    await waitFor(() => expect(callsTo('/api/auth/options')).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 0));
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument();
  });

  it('asks to confirm the email on 403 EMAIL_NOT_VERIFIED and resends the link', async () => {
    loginResponse = () => json(403, { error: { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' } });
    renderLogin();
    const ui = await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Confirm your email first. We sent you a link.');
    expect(replace).not.toHaveBeenCalled();
    await ui.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByText('Email sent. Check your inbox.')).toBeInTheDocument();
    expect(callsTo('/api/auth/resend-verification').map((call) => call.body)).toEqual([{ email: 'me@example.com' }]);
  });

  it('disables the button while the login is pending', async () => {
    let resolve: (response: Response) => void = () => undefined;
    loginResponse = () => new Promise<Response>((done) => (resolve = done));
    renderLogin();
    await fillAndSubmit();

    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
    resolve(json(200, { user }));
    await waitFor(() => expect(replace).toHaveBeenCalled());
  });
});
