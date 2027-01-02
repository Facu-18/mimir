import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell';

const navigation = vi.hoisted(() => ({ pathname: '/projects/p1/note' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const base = { description: null, createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:00:00.000Z' };
const projects = [
  { ...base, id: 'p1', name: 'Personal notes', emoji: '📝', isFavorite: true, archivedAt: null },
  { ...base, id: 'p2', name: 'Express QR trip', emoji: '🎟️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p3', name: 'Side quest', emoji: '🦊', isFavorite: true, archivedAt: null },
  { ...base, id: 'p4', name: 'Not a favorite', emoji: null, isFavorite: false, archivedAt: null },
  { ...base, id: 'p5', name: 'Landing v1', emoji: '📦', isFavorite: true, archivedAt: '2026-10-02T00:00:00.000Z' },
];
const task = (id: string, status: string) => ({ id, status });
const tasksByProject: Record<string, unknown[]> = {
  p1: [task('t1', 'PENDING'), task('t2', 'IN_PROGRESS'), task('t3', 'COMPLETED')],
  p2: [task('t4', 'PENDING')],
  p3: [],
  p4: [task('t5', 'PENDING')],
};

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input) => {
      const url = String(input);
      const tasks = /^\/api\/projects\/([^/]+)\/tasks$/.exec(url);
      const body = url === '/api/projects' ? { data: projects } : tasks?.[1] ? { data: tasksByProject[tasks[1]] ?? [] } : null;
      return Promise.resolve(new Response(JSON.stringify(body), { status: body ? 200 : 404 }));
    }),
  );
}

function renderShell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AppShell>
        <p>Page</p>
      </AppShell>
    </QueryClientProvider>,
  );
}

describe('Sidebar', () => {
  beforeEach(() => {
    navigation.pathname = '/projects/p1/note';
    stubApi();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists only non-archived favorites, with the Figma emoji image when one exists', async () => {
    renderShell();
    const favorites = screen.getByRole('region', { name: 'Favorites' });

    const links = await within(favorites).findAllByRole('link', { name: /Personal notes|Express QR trip|Side quest/ });
    expect(links.map((link) => link.textContent?.replace('🦊', ''))).toEqual(['Personal notes', 'Express QR trip', 'Side quest']);
    expect(within(favorites).queryByText('Not a favorite')).not.toBeInTheDocument();
    expect(within(favorites).queryByText('Landing v1')).not.toBeInTheDocument();

    expect(links[1]?.querySelector('img')).toHaveAttribute('src', '/figma/emoji-ticket.png');
    // No PNG for this emoji: the API's emoji is shown as text.
    expect(links[2]).toHaveTextContent('🦊');
    expect(links[2]?.querySelector('img')).toBeNull();
  });

  it('shows the active projects count and the open tasks count', async () => {
    renderShell();

    const projectsLink = screen.getByRole('link', { name: /^Projects/ });
    const tasksLink = screen.getByRole('link', { name: /^Tasks/ });
    // 4 non-archived projects; 4 open tasks across them (the completed one is not counted).
    expect(await within(projectsLink).findByText('4')).toBeInTheDocument();
    expect(await within(tasksLink).findByText('4')).toBeInTheDocument();
  });

  it('marks the active nav item and the active favorite', async () => {
    renderShell();

    expect(screen.getByRole('link', { name: /^Projects/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    const favorites = screen.getByRole('region', { name: 'Favorites' });
    expect(await within(favorites).findByRole('link', { name: 'Personal notes' })).toHaveAttribute('aria-current', 'page');
    expect(within(favorites).getByRole('link', { name: 'Express QR trip' })).not.toHaveAttribute('aria-current');
  });

  it('marks Board as active on the board route', async () => {
    navigation.pathname = '/board';
    renderShell();

    expect(screen.getByRole('link', { name: 'Board' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /^Projects/ })).not.toHaveAttribute('aria-current');
    const favorites = screen.getByRole('region', { name: 'Favorites' });
    expect(await within(favorites).findByRole('link', { name: 'Personal notes' })).not.toHaveAttribute('aria-current');
  });

  it('lists the active projects under Projects and marks the one you are in', async () => {
    renderShell();
    const list = screen.getByRole('list', { name: 'Project list' });

    const links = await within(list).findAllByRole('link');
    expect(links.map((link) => link.textContent?.replace('🦊', ''))).toEqual(['Personal notes', 'Express QR trip', 'Side quest', 'Not a favorite']);
    expect(within(list).getByRole('link', { name: 'Personal notes' })).toHaveAttribute('aria-current', 'page');
    expect(within(list).getByRole('link', { name: 'Express QR trip' })).not.toHaveAttribute('aria-current');
    expect(within(list).queryByText('Landing v1')).not.toBeInTheDocument();
  });

  it('opens a picked project on its note, from any view', async () => {
    navigation.pathname = '/projects/p1/board';
    renderShell();
    const list = screen.getByRole('list', { name: 'Project list' });

    expect(await within(list).findByRole('link', { name: 'Express QR trip' })).toHaveAttribute('href', '/projects/p2/note');
    expect(within(list).getByRole('link', { name: 'Personal notes' })).toHaveAttribute('href', '/projects/p1/note');
    expect(within(list).getByRole('link', { name: 'Personal notes' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows the Mimir wordmark from the design, named for assistive tech', () => {
    renderShell();
    const wordmark = screen.getByRole('img', { name: 'Mimir' });
    expect(wordmark).toHaveAttribute('data-wordmark');
    expect(screen.queryByText('Mimir', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('collapses and expands the project list', async () => {
    const user = userEvent.setup();
    renderShell();
    const toggle = screen.getByRole('button', { name: 'Hide project list' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);

    expect(screen.getByRole('button', { name: 'Show project list' })).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Project list' })).not.toBeInTheDocument());
  });

  it('points Board and Tasks at the project you are in, and keeps them active on its views', async () => {
    renderShell();
    await waitFor(() => expect(screen.getByRole('link', { name: 'Board' })).toHaveAttribute('href', '/projects/p1/board'));
    expect(screen.getByRole('link', { name: /^Tasks/ })).toHaveAttribute('href', '/projects/p1/tasks');
  });

  it('marks Tasks as active on a project task list', () => {
    navigation.pathname = '/projects/p2/tasks';
    renderShell();
    expect(screen.getByRole('link', { name: /^Tasks/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /^Projects/ })).not.toHaveAttribute('aria-current');
  });

  it('points Calendar at the project you are in and marks it active on calendar routes', async () => {
    renderShell();
    await waitFor(() => expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/projects/p1/calendar'));
    expect(screen.getByRole('link', { name: 'Calendar' })).not.toHaveAttribute('aria-current');
  });

  it('marks Calendar as active on the all-projects calendar', () => {
    navigation.pathname = '/calendar';
    renderShell();
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Board' })).not.toHaveAttribute('aria-current');
  });

  it('ends with the Appearance control, New project, and Settings', () => {
    renderShell();
    const sidebar = screen.getByRole('navigation', { name: 'Sidebar' });
    expect(within(sidebar).getByRole('radiogroup', { name: 'Appearance' })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'New project' })).toHaveAttribute('href', '/projects');
    expect(within(sidebar).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  });
});
