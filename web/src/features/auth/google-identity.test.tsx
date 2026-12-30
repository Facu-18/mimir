import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/login',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const scripts = () => document.querySelectorAll<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
const onlyScript = () => document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`)!;
const googleButton = () => screen.getByRole('button', { name: 'Continue with Google' });

beforeEach(() => {
  // Each test gets a fresh loader (its once-only promise is module state).
  vi.resetModules();
  for (const script of scripts()) script.remove();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Google Identity Services loader', () => {
  it('injects the GIS script only once across mounts and clicks, then opens the token client when it loads', async () => {
    const { GOOGLE_IDENTITY_SCRIPT_SRC } = await import('./google-identity');
    expect(GOOGLE_IDENTITY_SCRIPT_SRC).toBe(SCRIPT_SRC);
    const { GoogleSignInButton } = await import('./GoogleSignInButton');
    const props = { clientId: 'client-1', pending: false, onAccessToken: vi.fn(), onLoadError: vi.fn() };

    const first = render(<GoogleSignInButton {...props} />);
    first.unmount();
    render(<GoogleSignInButton {...props} />);
    fireEvent.click(googleButton());

    expect(scripts()).toHaveLength(1);
    expect(onlyScript().async).toBe(true);
    expect(googleButton()).toBeDisabled();
    expect(googleButton()).toHaveAttribute('aria-busy', 'true');

    const requestAccessToken = vi.fn();
    const initTokenClient = vi.fn(() => ({ requestAccessToken }));
    vi.stubGlobal('google', { accounts: { oauth2: { initTokenClient } } });
    await act(async () => {
      onlyScript().dispatchEvent(new Event('load'));
    });

    expect(initTokenClient).toHaveBeenCalledTimes(1);
    expect(requestAccessToken).toHaveBeenCalledTimes(1);
    expect(props.onLoadError).not.toHaveBeenCalled();
    expect(scripts()).toHaveLength(1);
  });

  it('shows the Google error on click when the script fails to load, and the button works again', async () => {
    const { GoogleSignIn } = await import('./GoogleSignIn');
    const onError = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GoogleSignIn clientId="client-1" onStart={vi.fn()} onError={onError} />
      </QueryClientProvider>,
    );
    await act(async () => {
      onlyScript().dispatchEvent(new Event('error'));
    });

    fireEvent.click(googleButton());

    await waitFor(() => expect(onError).toHaveBeenCalledWith('Could not sign in with Google. Try again.'));
    expect(googleButton()).toBeEnabled();
    expect(scripts()).toHaveLength(1);
  });
});
