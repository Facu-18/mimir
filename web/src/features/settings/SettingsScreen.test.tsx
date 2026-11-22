import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsScreen } from './SettingsScreen';

const router = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ ...router, replace: vi.fn(), prefetch: vi.fn() }),
}));

/** jsdom starts with one history entry; a second one means Settings was opened from a page. */
function openedFromAnotherPage(opened: boolean) {
  vi.spyOn(window.history, 'length', 'get').mockReturnValue(opened ? 2 : 1);
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SettingsScreen />
    </QueryClientProvider>,
  );
}

describe('SettingsScreen', () => {
  beforeEach(() => {
    router.back.mockReset();
    router.push.mockReset();
  });

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify({ provider: 'anthropic', model: 'claude-haiku-5-5' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('goes back when Escape is pressed', async () => {
    openedFromAnotherPage(true);
    renderScreen();

    await userEvent.keyboard('{Escape}');

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('goes back when the red close light is clicked', async () => {
    openedFromAnotherPage(true);
    renderScreen();

    await userEvent.click(screen.getByRole('button', { name: 'Close Settings' }));

    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('goes home when Settings was opened directly', async () => {
    openedFromAnotherPage(false);
    renderScreen();

    await userEvent.keyboard('{Escape}');

    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/');
  });

  it('lets Escape close an open popup menu without leaving Settings', async () => {
    openedFromAnotherPage(true);
    renderScreen();
    const popup = screen.getByRole('button', { name: 'Analyze after I stop typing' });
    await userEvent.click(popup);
    expect(popup).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{Escape}');

    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(router.back).not.toHaveBeenCalled();
  });
});
