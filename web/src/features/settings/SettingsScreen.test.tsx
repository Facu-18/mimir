import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import { SettingsScreen } from './SettingsScreen';

function ToolbarProbe() {
  const config = useToolbarConfig();
  return (
    <output data-testid="toolbar">
      {config.title}|{config.center === null ? 'no-center' : 'center'}
    </output>
  );
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToolbarProvider>
        <ToolbarProbe />
        <SettingsScreen />
      </ToolbarProvider>
    </QueryClientProvider>,
  );
}

describe('SettingsScreen', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response(JSON.stringify({ provider: 'lmstudio', model: 'qwen/qwen3-8b' }), { status: 200, headers: { 'Content-Type': 'application/json' } })),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('is a page of the app: it titles the toolbar and leaves its middle empty', () => {
    renderScreen();
    expect(screen.getByTestId('toolbar')).toHaveTextContent('Settings|no-center');
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toHaveAttribute('aria-selected', 'true');
  });

  it('has no window chrome: no traffic lights and no close light', () => {
    const { container } = renderScreen();
    expect(screen.queryByRole('button', { name: 'Close Settings' })).not.toBeInTheDocument();
    expect(container.querySelector('img[src*="traffic-lights"]')).toBeNull();
  });

  it('lets Escape close an open popup menu', async () => {
    renderScreen();
    const popup = screen.getByRole('button', { name: 'Analyze after I stop typing' });
    await userEvent.click(popup);
    expect(popup).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{Escape}');

    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toBeInTheDocument();
  });
});
