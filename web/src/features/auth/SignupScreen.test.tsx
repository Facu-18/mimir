import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignupScreen } from './SignupScreen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/signup',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Ada', email: 'ada@example.com', timezone: 'UTC', emailVerified: false };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let signupResponse: () => Response;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  replace.mockClear();
  signupResponse = () => json(201, { user, verificationRequired: true });
  fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === '/api/auth/resend-verification') return new Response(null, { status: 202 });
    return signupResponse();
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function callsTo(url: string) {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => (init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined));
}

function renderSignup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SignupScreen />
    </QueryClientProvider>,
  );
}

async function fillAndSubmit(password = 'correct horse battery') {
  const ui = userEvent.setup();
  await ui.type(screen.getByLabelText('Name'), 'Ada');
  await ui.type(screen.getByLabelText('Email'), 'ada@example.com');
  await ui.type(screen.getByLabelText('Password'), `${password}{Enter}`);
  return ui;
}

describe('SignupScreen', () => {
  it('shows name, email and password with the length hint, and a link back to log in', () => {
    renderSignup();
    expect(screen.getByRole('heading', { level: 1, name: 'Create your Mimir account' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('At least 10 characters');
    expect(screen.getByText(/Already have an account\?/)).toHaveTextContent('Already have an account? Log in');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows and hides the password with the toggle', async () => {
    renderSignup();
    const ui = userEvent.setup();
    await ui.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('creates the account, then shows "Check your inbox" naming the email, and resends the link', async () => {
    renderSignup();
    const ui = await fillAndSubmit();

    expect(await screen.findByRole('heading', { level: 1, name: 'Check your inbox' })).toBeInTheDocument();
    expect(screen.getByText(/ada@example\.com/)).toBeInTheDocument();
    const [body] = callsTo('/api/auth/signup');
    expect(body).toEqual({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'correct horse battery',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect(replace).not.toHaveBeenCalled();

    await ui.click(screen.getByRole('button', { name: 'Resend email' }));
    expect(await screen.findByText('Email sent. Check your inbox.')).toBeInTheDocument();
    expect(callsTo('/api/auth/resend-verification')).toEqual([{ email: 'ada@example.com' }]);
  });

  it('shows the field errors from the 400 details next to their fields', async () => {
    signupResponse = () =>
      json(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request',
          details: [{ path: 'password', message: 'Too small: expected string to have >=10 characters' }],
        },
      });
    renderSignup();
    await fillAndSubmit('short');

    const password = screen.getByLabelText('Password');
    expect(await screen.findByText('Too small: expected string to have >=10 characters')).toBeInTheDocument();
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription(/Too small: expected string to have >=10 characters/);
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid');
  });

  it('says sign-up is closed on 403 SIGNUP_DISABLED', async () => {
    signupResponse = () => json(403, { error: { code: 'SIGNUP_DISABLED', message: 'Sign-up is disabled' } });
    renderSignup();
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-up is closed right now.');
  });

  it('says the email is taken on 409 EMAIL_TAKEN, with a link to log in', async () => {
    signupResponse = () => json(409, { error: { code: 'EMAIL_TAKEN', message: 'Email taken' } });
    renderSignup();
    await fillAndSubmit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That email already has an account.');
    expect(within(alert).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });
});
