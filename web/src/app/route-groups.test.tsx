import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Desktop } from '@/features/shell/Desktop';
import SettingsPage from './(desktop)/settings/page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

/** Vitest runs from `web/`, and jsdom's `import.meta.url` is not a file URL. */
const appDir = join(process.cwd(), 'src', 'app');
const at = (path: string) => join(appDir, path);

describe('route groups', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps every URL: the groups add no path segment', () => {
    expect(existsSync(at('(app)/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/board/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/tasks/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/[projectId]/note/page.tsx'))).toBe(true);
    expect(existsSync(at('(desktop)/settings/page.tsx'))).toBe(true);
    // Only the groups and the root layout sit at the top, so no route is reachable twice.
    expect(readdirSync(appDir).filter((entry) => !entry.endsWith('.test.tsx')).sort()).toEqual(['(app)', '(desktop)', 'layout.tsx']);
  });

  it('wraps only the (app) group in the main window', () => {
    expect(existsSync(at('(app)/layout.tsx'))).toBe(true);
    expect(existsSync(at('(desktop)/layout.tsx'))).toBe(false);
  });

  it('renders /settings on the bare desktop, without the sidebar or the toolbar', () => {
    // The Mimir AI pane reads the model in use from /api/ai/info.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ provider: 'anthropic', model: 'claude-haiku-5-5' })),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Desktop>
          <SettingsPage />
        </Desktop>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('region', { name: 'Mimir AI' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sidebar' })).not.toBeInTheDocument();
    // The main window's toolbar title is the page's only h1.
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByTestId('desktop')).toContainElement(screen.getByRole('region', { name: 'Mimir AI' }));
  });
});
