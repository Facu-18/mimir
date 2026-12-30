import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';

vi.mock('next/navigation', () => ({
  usePathname: () => '/forgot-password',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let forgotResponse: () => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  forgotResponse = () => new Response(null, { status: 202 });
  fetchMock = vi.fn<typeof fetch>(async () => forgotResponse());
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

function renderForgot() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ForgotPasswordScreen />
    </QueryClientProvider>,
  );
}

async function submit(email = ' ada@example.com ') {
  const ui = userEvent.setup();
  await ui.type(screen.getByLabelText('Email'), email);
  await ui.click(screen.getByRole('button', { name: 'Send reset link' }));
  return ui;
}

describe('ForgotPasswordScreen', () => {
  it('shows an email field, "Send reset link", and a link back to log in', () => {
    renderForgot();
    expect(screen.getByRole('heading', { level: 1, name: 'Forgot your password?' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('posts the email, then shows "Check your inbox" without saying whether the account exists', async () => {
    renderForgot();
    await submit();

    expect(await screen.findByRole('heading', { level: 1, name: 'Check your inbox' })).toBeInTheDocument();
    expect(callsTo('/api/auth/forgot-password')).toEqual([{ email: 'ada@example.com' }]);
    expect(
      screen.getByText((_, node) =>
        node?.tagName === 'P' &&
        node.textContent ===
          'If an account exists for ada@example.com, we sent a link to reset its password. It expires in 1 hour.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the email error from a 400 under the field', async () => {
    forgotResponse = () =>
      json(400, {
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'email', message: 'Invalid email address' }] },
      });
    renderForgot();
    await submit('nope');

    const email = screen.getByLabelText('Email');
    expect(await screen.findByText('Invalid email address')).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Invalid email address');
    expect(screen.queryByRole('heading', { name: 'Check your inbox' })).not.toBeInTheDocument();
  });

  it('shows the connection error when the API cannot be reached', async () => {
    forgotResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    renderForgot();
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach Mimir. Check your connection and try again.');
  });
});
