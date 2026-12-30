import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/api/query-keys';
import { ResetPasswordScreen } from './ResetPasswordScreen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/reset-password',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Ada', email: 'ada@example.com', timezone: 'UTC', emailVerified: true };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let resetResponse: () => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  replace.mockClear();
  resetResponse = () => json(200, { user });
  fetchMock = vi.fn<typeof fetch>(async () => resetResponse());
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function callsTo(url: string) {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => (init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined));
}

function renderReset(path: string) {
  window.history.replaceState(null, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.projects.list(), [{ id: 'previous-user-project' }]);
  render(
    <QueryClientProvider client={client}>
      <ResetPasswordScreen />
    </QueryClientProvider>,
  );
  return client;
}

async function submit(password = 'correct horse battery') {
  const ui = userEvent.setup();
  await ui.type(await screen.findByLabelText('New password'), password);
  await ui.click(screen.getByRole('button', { name: 'Set new password' }));
  return ui;
}

describe('ResetPasswordScreen', () => {
  it('shows "Set a new password" with a new-password field and the eye toggle', async () => {
    renderReset('/reset-password?token=abc123');
    expect(screen.getByRole('heading', { level: 1, name: 'Set a new password' })).toBeInTheDocument();
    const password = await screen.findByLabelText('New password');
    expect(password).toHaveAttribute('autocomplete', 'new-password');
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('posts the token and password, clears the cache, stores the user, and goes to /', async () => {
    const client = renderReset('/reset-password?token=abc123');
    await submit();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(callsTo('/api/auth/reset-password')).toEqual([{ token: 'abc123', password: 'correct horse battery' }]);
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toEqual({ user });
  });

  it('on INVALID_RESET_TOKEN says the link expired and links to /forgot-password', async () => {
    resetResponse = () => json(400, { error: { code: 'INVALID_RESET_TOKEN', message: 'Invalid or expired token' } });
    renderReset('/reset-password?token=used');
    await submit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This link expired or was already used.');
    expect(screen.getByRole('link', { name: 'Send a new link' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the password error from a 400 under the field', async () => {
    resetResponse = () =>
      json(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request',
          details: [{ path: 'password', message: 'Too small: expected string to have >=10 characters' }],
        },
      });
    renderReset('/reset-password?token=abc123');
    await submit('short');

    const password = screen.getByLabelText('New password');
    expect(await screen.findByText('Too small: expected string to have >=10 characters')).toBeInTheDocument();
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription(/Too small: expected string to have >=10 characters/);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the connection error when the API cannot be reached', async () => {
    resetResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    renderReset('/reset-password?token=abc123');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach Mimir. Check your connection and try again.');
  });

  it('treats a link without a token like an expired one, with no reset call', async () => {
    renderReset('/reset-password');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This link expired or was already used.');
    expect(within(alert.parentElement as HTMLElement).getByRole('link', { name: 'Send a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
