import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/features/shell/AppShell';
import type { Project } from '@/lib/api/types';
import { ProjectsGallery } from './ProjectsGallery';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects',
  useRouter: () => router,
}));

const base = { createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' };
let projects: Project[];
const tasksByProject: Record<string, { id: string; status: string }[]> = {
  p1: [
    { id: 't1', status: 'COMPLETED' },
    { id: 't2', status: 'PENDING' },
    { id: 't3', status: 'IN_PROGRESS' },
  ],
  p2: [{ id: 't4', status: 'PENDING' }],
  p3: [
    { id: 't5', status: 'COMPLETED' },
    { id: 't6', status: 'COMPLETED' },
  ],
};
const notesByProject: Record<string, { id: string }[]> = { p1: [{ id: 'n1' }, { id: 'n2' }], p2: [{ id: 'n3' }], p3: [] };

type Call = { method: string; url: string; body: unknown };
let calls: Call[];

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

function stubApi() {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, body });

      if (url === '/api/projects' && method === 'GET') return json({ data: projects });
      if (url === '/api/projects' && method === 'POST') {
        const created: Project = {
          ...base,
          id: 'new1',
          isFavorite: false,
          archivedAt: null,
          ...(body as Pick<Project, 'name' | 'description' | 'emoji'>),
        };
        projects = [...projects, created];
        return json(created, 201);
      }
      const patch = /^\/api\/projects\/([^/]+)$/.exec(url);
      if (patch?.[1] && method === 'PATCH') {
        const changes = body as { isFavorite?: boolean; archived?: boolean };
        projects = projects.map((project) =>
          project.id === patch[1]
            ? {
                ...project,
                ...(changes.isFavorite !== undefined && { isFavorite: changes.isFavorite }),
                ...(changes.archived !== undefined && { archivedAt: changes.archived ? '2026-11-22T10:00:00.000Z' : null }),
              }
            : project,
        );
        return json(projects.find((project) => project.id === patch[1]));
      }
      const tasks = /^\/api\/projects\/([^/]+)\/tasks$/.exec(url);
      if (tasks?.[1]) return json({ data: tasksByProject[tasks[1]] ?? [] });
      const notes = /^\/api\/projects\/([^/]+)\/notes$/.exec(url);
      if (notes?.[1] && method === 'POST') return json({ id: 'note-new', projectId: notes[1] }, 201);
      if (notes?.[1]) return json({ data: notesByProject[notes[1]] ?? [] });
      return json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    }),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <AppShell>
        <ProjectsGallery />
      </AppShell>
    </QueryClientProvider>,
  );
  return { invalidate };
}

describe('ProjectsGallery', () => {
  beforeEach(() => {
    projects = [
      { ...base, id: 'p1', name: 'Personal notes', description: 'Ideas del día a día.', emoji: '📝', isFavorite: true, archivedAt: null },
      { ...base, id: 'p2', name: 'Side quest', description: null, emoji: '🦊', isFavorite: false, archivedAt: null },
      { ...base, id: 'p3', name: 'Landing v1', description: null, emoji: '📦', isFavorite: false, archivedAt: '2026-10-02T12:00:00.000Z' },
    ];
    router.push.mockClear();
    stubApi();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows favorites, other projects, and archived projects in their own sections', async () => {
    renderPage();
    const main = screen.getByRole('main');

    const favorites = await within(main).findByRole('region', { name: 'Favorites' });
    const others = within(main).getByRole('region', { name: 'Projects' });
    const archived = within(main).getByRole('region', { name: 'Archived' });

    expect(within(favorites).getByRole('article', { name: 'Personal notes' })).toBeInTheDocument();
    expect(within(others).getByRole('article', { name: 'Side quest' })).toBeInTheDocument();
    expect(within(archived).getByRole('article', { name: 'Landing v1' })).toBeInTheDocument();
    expect(within(favorites).getByRole('button', { name: /New Project/ })).toHaveTextContent('Start with a blank note');

    // Progress and counts come from the project's tasks and notes.
    const card = within(favorites).getByRole('article', { name: 'Personal notes' });
    expect(await within(card).findByText('1 of 3 done')).toBeInTheDocument();
    expect(within(card).getByText('2 notes')).toBeInTheDocument();
    expect(within(card).getByText('3 tasks')).toBeInTheDocument();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');

    const archivedCard = within(archived).getByRole('article', { name: 'Landing v1' });
    expect(await within(archivedCard).findByText('2 of 2 done')).toBeInTheDocument();
    expect(within(archivedCard).getByText(/^Archived Oct 2(, 2026)?$/)).toBeInTheDocument();
    expect(archivedCard.querySelector('img')).toHaveAttribute('src', '/figma/emoji-package.png');

    // The toolbar counts active projects and archived ones.
    expect(screen.getByText('2 projects · 1 archived')).toBeInTheDocument();
  });

  it('toggles a favorite with PATCH, invalidates the projects query, and updates the sidebar', async () => {
    const user = userEvent.setup();
    const { invalidate } = renderPage();
    const sidebarFavorites = screen.getByRole('region', { name: 'Favorites' });

    await user.click(await screen.findByRole('button', { name: 'Add Side quest to favorites' }));

    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'PATCH', url: '/api/projects/p2', body: { isFavorite: true } }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['projects'] });
    expect(await within(sidebarFavorites).findByRole('link', { name: 'Side quest' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Side quest from favorites' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('archives a project from the card menu', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'More actions for Personal notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Archive' }));

    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'PATCH', url: '/api/projects/p1', body: { archived: true } }),
    );
    const archived = within(screen.getByRole('main')).getByRole('region', { name: 'Archived' });
    expect(await within(archived).findByRole('article', { name: 'Personal notes' })).toBeInTheDocument();
  });

  it('creates a project from the sheet, creates its first note, and opens it', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'New Project' }));
    const sheet = await screen.findByRole('dialog', { name: 'New Project' });
    expect(within(sheet).getByRole('button', { name: 'Create Project' })).toBeDisabled();

    await user.type(within(sheet).getByLabelText('Name'), '  Trip to Bariloche ');
    await user.type(within(sheet).getByLabelText('Description'), 'Planning');
    await user.click(within(sheet).getByRole('radio', { name: '💡' }));
    await user.click(within(sheet).getByRole('button', { name: 'Create Project' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/projects/new1/note'));
    const writes = calls.filter((call) => call.method === 'POST');
    expect(writes).toEqual([
      { method: 'POST', url: '/api/projects', body: { name: 'Trip to Bariloche', description: 'Planning', emoji: '💡' } },
      { method: 'POST', url: '/api/projects/new1/notes', body: {} },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
