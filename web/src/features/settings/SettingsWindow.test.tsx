import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFERENCES_STORAGE_KEY } from '@/lib/preferences';
import { SettingsWindow } from './SettingsWindow';
import { SETTINGS_STORAGE_KEY } from './use-settings';

// The General pane holds the Log out action, which navigates with the router.
vi.mock('next/navigation', () => ({
  usePathname: () => '/settings',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

let aiInfo: () => Response;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  aiInfo = () => json(200, { provider: 'anthropic', model: 'claude-haiku-5-5' });
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input) =>
      Promise.resolve(String(input) === '/api/ai/info' ? aiInfo() : json(404, { error: { code: 'ROUTE_NOT_FOUND', message: '' } })),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function renderWindow() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SettingsWindow />
    </QueryClientProvider>,
  );
}

function stored(): Record<string, unknown> {
  return JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as Record<string, unknown>;
}

describe('SettingsWindow', () => {
  it('opens on the Mimir AI tab with the design copy', () => {
    renderWindow();
    expect(screen.getByRole('heading', { level: 2, name: 'Mimir AI' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Analyze after I stop typing' })).toHaveTextContent('10 seconds');
    expect(screen.getByText(/Mimir only sends what changed since the last analysis/)).toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  });

  it('does not show which AI model analyzes notes, nor the other one', async () => {
    renderWindow();
    expect(await screen.findByRole('button', { name: 'Analyze after I stop typing' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByText(/Claude|Haiku|Qwen|In use/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Model' })).not.toBeInTheDocument();
  });

  it('locks the options the backend does not support, showing what it really does', () => {
    renderWindow();
    const review = screen.getByRole('button', { name: 'Full review of the note' });
    expect(review).toBeDisabled();
    expect(review).toHaveAttribute('aria-disabled', 'true');
    expect(review).toHaveTextContent('Not available yet');

    const policy = screen.getByRole('button', { name: 'When Mimir suggests changes' });
    expect(policy).toBeDisabled();
    expect(policy).toHaveAttribute('aria-disabled', 'true');
    expect(policy).toHaveTextContent('Apply, ask on my edits');
    expect(screen.getByText('This is how Mimir works today')).toBeInTheDocument();

    const expected: [string, boolean][] = [
      ['Never overwrite my manual edits', true],
      ['Keep the original phrase on dates', true],
      ['Delete tasks when I delete text', false],
    ];
    for (const [name, checked] of expected) {
      const toggle = screen.getByRole('switch', { name });
      expect(toggle).toBeDisabled();
      expect(toggle).toHaveAttribute('aria-disabled', 'true');
      expect(toggle).toHaveAttribute('aria-checked', String(checked));
    }
  });

  it('ignores clicks on a locked toggle', async () => {
    const user = userEvent.setup();
    renderWindow();
    const toggle = screen.getByRole('switch', { name: 'Delete tasks when I delete text' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it('chooses an analysis delay, closes the menu and persists it', async () => {
    const user = userEvent.setup();
    renderWindow();
    const popup = screen.getByRole('button', { name: 'Analyze after I stop typing' });
    await user.click(popup);
    expect(popup).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Analyze after I stop typing' });
    expect(within(menu).getByRole('menuitemradio', { name: /10 seconds/ })).toHaveAttribute('aria-checked', 'true');

    await user.click(within(menu).getByRole('menuitemradio', { name: /30 seconds/ }));
    expect(popup).toHaveTextContent('30 seconds');
    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(stored()).toEqual({ analyzeDelaySeconds: 30 });
  });

  it('closes a popup menu with Escape without changing the value', async () => {
    const user = userEvent.setup();
    renderWindow();
    const popup = screen.getByRole('button', { name: 'Analyze after I stop typing' });
    await user.click(popup);
    await user.keyboard('{ArrowDown}{Escape}');
    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(popup).toHaveTextContent('10 seconds');
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it('switches tabs, retitles the window and shows a placeholder pane', async () => {
    const user = userEvent.setup();
    renderWindow();
    await user.click(screen.getByRole('tab', { name: 'Notifications' }));
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('heading', { level: 2, name: 'Notifications' })).toBeInTheDocument();
    expect(await screen.findByText('Notification preferences are not available yet.')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Mimir AI' }));
    expect(await screen.findByRole('button', { name: 'Analyze after I stop typing' })).toBeInTheDocument();
  });

  it('has an Autocorrect switch in General, on by default, that persists when turned off', async () => {
    const user = userEvent.setup();
    const view = renderWindow();
    await user.click(screen.getByRole('tab', { name: 'General' }));
    const toggle = await screen.findByRole('switch', { name: 'Autocorrect' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toEqual({ autocorrect: false, theme: 'system' });
    view.unmount();
    renderWindow();
    await user.click(screen.getByRole('tab', { name: 'General' }));
    expect(await screen.findByRole('switch', { name: 'Autocorrect' })).toHaveAttribute('aria-checked', 'false');
  });

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup();
    renderWindow();
    screen.getByRole('tab', { name: 'Mimir AI' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveFocus();
  });
});
