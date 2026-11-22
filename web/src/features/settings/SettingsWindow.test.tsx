import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsWindow } from './SettingsWindow';
import { SETTINGS_STORAGE_KEY } from './use-settings';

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

  it('shows the model the API reports as in use, and Qwen as not available', async () => {
    renderWindow();
    const claude = screen.getByRole('radio', { name: /Claude Haiku/ });
    expect(await within(claude).findByText('In use')).toBeInTheDocument();
    expect(claude).toHaveAttribute('aria-checked', 'true');

    const qwen = screen.getByRole('radio', { name: /Qwen · local/ });
    expect(qwen).toBeDisabled();
    expect(qwen).toHaveAttribute('aria-disabled', 'true');
    expect(qwen).toHaveAttribute('aria-checked', 'false');
    expect(within(qwen).getByText('Not available yet')).toBeInTheDocument();
  });

  it('does not claim a model is in use when the API cannot say', async () => {
    aiInfo = () => json(500, { error: { code: 'INTERNAL', message: 'down' } });
    renderWindow();
    const claude = screen.getByRole('radio', { name: /Claude Haiku/ });
    expect(await within(claude).findByText('Not checked')).toBeInTheDocument();
    expect(claude).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('In use')).not.toBeInTheDocument();
  });

  it('does not let Qwen be selected, and stores no model choice', async () => {
    const user = userEvent.setup();
    renderWindow();
    await within(screen.getByRole('radio', { name: /Claude Haiku/ })).findByText('In use');
    await user.click(screen.getByRole('radio', { name: /Qwen · local/ }));
    expect(screen.getByRole('radio', { name: /Qwen · local/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: /Claude Haiku/ })).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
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
    expect(await screen.findByRole('radio', { name: /Claude Haiku/ })).toBeInTheDocument();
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
