import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/api/query-keys';
import { VerifyEmailScreen } from './VerifyEmailScreen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/verify-email',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace, prefetch: vi.fn() }),
}));

const user = { id: 'u1', name: 'Ada', email: 'ada@example.com', timezone: 'UTC', emailVerified: true };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let verifyResponse: () => Response;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  replace.mockClear();
  verifyResponse = () => json(200, { user });
  fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === '/api/auth/resend-verification') return new Response(null, { status: 202 });
    return verifyResponse();
  });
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

function renderVerify(path: string) {
  window.history.replaceState(null, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.projects.list(), [{ id: 'previous-user-project' }]);
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <VerifyEmailScreen />
      </QueryClientProvider>
    </StrictMode>,
  );
  return client;
}

describe('VerifyEmailScreen', () => {
  it('verifies the token once (even under StrictMode), clears the cache, and goes to /', async () => {
    const client = renderVerify('/verify-email?token=abc123');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(callsTo('/api/auth/verify-email')).toEqual([{ token: 'abc123' }]);
    expect(client.getQueryData(queryKeys.projects.list())).toBeUndefined();
    expect(client.getQueryData(queryKeys.auth.me)).toEqual({ user });
  });

  it('on 400 says the link expired and sends a new one to the typed email', async () => {
    verifyResponse = () =>
      json(400, { error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'Invalid or expired token' } });
    renderVerify('/verify-email?token=used');

    expect(await screen.findByRole('alert')).toHaveTextContent('This link expired or was already used.');
    expect(replace).not.toHaveBeenCalled();

    const ui = userEvent.setup();
    await ui.type(screen.getByLabelText('Email'), 'ada@example.com');
    await ui.click(screen.getByRole('button', { name: 'Send a new link' }));

    expect(await screen.findByText('Email sent. Check your inbox.')).toBeInTheDocument();
    expect(callsTo('/api/auth/resend-verification')).toEqual([{ email: 'ada@example.com' }]);
  });

  it('treats a link without a token like an expired one, with no verify call', async () => {
    renderVerify('/verify-email');

    expect(await screen.findByRole('alert')).toHaveTextContent('This link expired or was already used.');
    expect(callsTo('/api/auth/verify-email')).toEqual([]);
  });
});
