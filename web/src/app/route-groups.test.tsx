import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/features/shell/AppShell';
import SettingsPage from './(app)/settings/page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

/** Vitest runs from `web/`, and jsdom's `import.meta.url` is not a file URL. */
const appDir = join(process.cwd(), 'src', 'app');
const at = (path: string) => join(appDir, path);

describe('routes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps every URL inside the one (app) group, Settings included', () => {
    expect(existsSync(at('(app)/layout.tsx'))).toBe(true);
    expect(existsSync(at('(app)/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/board/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/tasks/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/calendar/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/[projectId]/calendar/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/[projectId]/note/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/[projectId]/board/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/projects/[projectId]/tasks/page.tsx'))).toBe(true);
    expect(existsSync(at('(app)/settings/page.tsx'))).toBe(true);
    // No free-floating windows: only the auth pages sit next to the group, outside the shell.
    expect(existsSync(at('login/page.tsx'))).toBe(true);
    expect(existsSync(at('signup/page.tsx'))).toBe(true);
    expect(existsSync(at('verify-email/page.tsx'))).toBe(true);
    expect(existsSync(at('forgot-password/page.tsx'))).toBe(true);
    expect(existsSync(at('reset-password/page.tsx'))).toBe(true);
    expect(readdirSync(appDir).filter((entry) => !entry.endsWith('.test.tsx')).sort()).toEqual([
      '(app)',
      'forgot-password',
      'icon.svg',
      'layout.tsx',
      'login',
      'reset-password',
      'signup',
      'verify-email',
    ]);
  });

  it('renders /settings inside the app frame, with the sidebar and no traffic lights', () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/ai/info') return Response.json({ provider: 'lmstudio', model: 'qwen/qwen3-8b' });
      return Response.json([]);
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <AppShell>
          <SettingsPage />
        </AppShell>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('navigation', { name: 'Sidebar' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('region', { name: 'Mimir AI' })).toBeInTheDocument();
    expect(container.querySelector('img[src*="traffic-lights"]')).toBeNull();
  });
});
