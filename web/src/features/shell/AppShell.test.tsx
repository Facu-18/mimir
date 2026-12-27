import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';

const push = vi.fn();
let pathname = '/projects/p1/note';

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const project = {
  id: 'p1',
  name: 'Suite',
  description: null,
  emoji: '📁',
  isFavorite: false,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  pathname = '/projects/p1/note';
  push.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith('/api/projects') ? [project] : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderShell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AppShell>
        <textarea aria-label="Note" />
      </AppShell>
    </QueryClientProvider>,
  );
}

describe('AppShell keyboard shortcuts', () => {
  it('closes and reopens the sidebar with Escape', async () => {
    renderShell();
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'Show sidebar' })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument());
  });

  it('switches to the board of the current project with Alt+2', async () => {
    renderShell();
    fireEvent.keyDown(document.body, { key: '2', code: 'Digit2', altKey: true });
    expect(push).toHaveBeenCalledWith('/projects/p1/board');
  });

  it('switches to the calendar of all projects with Alt+4 from an unscoped view', async () => {
    pathname = '/board';
    renderShell();
    fireEvent.keyDown(document.body, { key: '4', code: 'Digit4', altKey: true });
    expect(push).toHaveBeenCalledWith('/calendar');
  });

  it('lists the shortcuts with ? and closes the list with Escape without touching the sidebar', async () => {
    const user = userEvent.setup();
    renderShell();
    fireEvent.keyDown(document.body, { key: '?' });

    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Show or hide the sidebar')).toBeInTheDocument();
    expect(within(dialog).getByText('Calendar')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();
  });
});
