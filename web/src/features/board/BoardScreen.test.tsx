import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import { BoardScreen } from './BoardScreen';

const base = { description: null, createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:00:00.000Z' };
const projects = [
  { ...base, id: 'p1', name: 'Darío’s shop', emoji: '🛍️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p2', name: 'Express QR trip', emoji: '🎟️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p3', name: 'Old', emoji: null, isFavorite: false, archivedAt: '2026-10-01T00:00:00.000Z' },
];
const task = (id: string, projectId: string, title: string, status: string, extra: object = {}) => ({
  ...base,
  id,
  projectId,
  title,
  status,
  dueDate: null,
  dueTime: null,
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  ...extra,
});
const tasksByProject: Record<string, unknown[]> = {
  p1: [
    task('t1', 'p1', 'Ajustar frontend del negocio de Darío', 'PENDING', { source: 'AI' }),
    task('t2', 'p1', 'Revisar diseño de la landing', 'COMPLETED'),
  ],
  p2: [
    task('t3', 'p2', 'Implementar viaje express con QR', 'IN_PROGRESS', { source: 'AI' }),
    task('t4', 'p2', 'Generar QR firmado por viaje', 'IN_PROGRESS'),
  ],
  p3: [task('t5', 'p3', 'Archived project task', 'PENDING')],
};

function stubApi() {
  const fetchMock = vi.fn<typeof fetch>((input) => {
    const url = String(input);
    const tasks = /^\/api\/projects\/([^/]+)\/tasks$/.exec(url);
    const body = url === '/api/projects' ? { data: projects } : tasks?.[1] ? { data: tasksByProject[tasks[1]] ?? [] } : null;
    return Promise.resolve(new Response(JSON.stringify(body), { status: body ? 200 : 404 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function ToolbarProbe() {
  const config = useToolbarConfig();
  return (
    <output data-testid="toolbar">
      {config.title} / {config.subtitle} / {config.primaryAction?.label}
    </output>
  );
}

function renderBoard(projectId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToolbarProvider>
        <ToolbarProbe />
        <BoardScreen {...(projectId && { projectId })} />
      </ToolbarProvider>
    </QueryClientProvider>,
  );
}

describe('BoardScreen', () => {
  it('shows the page loader while the tasks load, then removes it', async () => {
    let releaseTasks: () => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = String(input);
      if (url === '/api/projects') return Promise.resolve(new Response(JSON.stringify({ data: projects })));
      return new Promise((resolve) => {
        releaseTasks = () => resolve(new Response(JSON.stringify({ data: [] })));
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderBoard('p1');

    expect(await screen.findByRole('status', { name: 'Loading' })).toBeInTheDocument();

    releaseTasks();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull());
  });

  it('shows only the picked project and never fetches the other projects', async () => {
    const fetchMock = stubApi();
    renderBoard('p2');

    const progress = await screen.findByRole('region', { name: 'In progress' });
    await within(progress).findByText('Implementar viaje express con QR');
    expect(screen.queryByText('Ajustar frontend del negocio de Darío')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'To do' })).getByLabelText('0 tasks')).toHaveTextContent('0');
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain('/api/projects/p1/tasks');
  });

  it('says so when the picked project is archived or gone', async () => {
    stubApi();
    renderBoard('p3');

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
    expect(screen.queryByText('Archived project task')).not.toBeInTheDocument();
  });

  it('shows the active projects’ tasks in To do, In progress, and Done with their counts', async () => {
    const fetchMock = stubApi();
    renderBoard();

    const todo = await screen.findByRole('region', { name: 'To do' });
    const progress = screen.getByRole('region', { name: 'In progress' });
    const done = screen.getByRole('region', { name: 'Done' });

    await within(todo).findByText('Ajustar frontend del negocio de Darío');
    expect(within(todo).getByLabelText('1 task')).toHaveTextContent('1');
    expect(within(progress).getByLabelText('2 tasks')).toHaveTextContent('2');
    expect(within(done).getByLabelText('1 task')).toHaveTextContent('1');
    expect(within(progress).getByText('Generar QR firmado por viaje')).toBeInTheDocument();
    expect(within(done).getByText('Revisar diseño de la landing')).toBeInTheDocument();

    // Archived projects stay off the board and are never fetched.
    expect(screen.queryByText('Archived project task')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain('/api/projects/p3/tasks');
  });

  it('labels each card with its project chip and marks AI tasks with the Mimir star', async () => {
    stubApi();
    renderBoard();

    const card = (await screen.findByText('Implementar viaje express con QR')).closest('article');
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText('Express QR trip')).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText('Created by Mimir')).toBeInTheDocument();

    const manual = screen.getByText('Generar QR firmado por viaje').closest('article');
    expect(within(manual as HTMLElement).queryByText('Created by Mimir')).not.toBeInTheDocument();
  });

  it('fills the toolbar with the board title, task count, and New task', async () => {
    stubApi();
    renderBoard();
    expect(await screen.findByText('Board / 4 tasks / New task')).toBeInTheDocument();
  });

  it('makes every card a keyboard-draggable item', async () => {
    stubApi();
    renderBoard();
    const item = (await screen.findByText('Generar QR firmado por viaje')).closest('li');
    expect(item).toHaveAttribute('tabindex', '0');
    expect(item).toHaveAttribute('aria-roledescription', 'draggable task');
  });

  it('opens the new task form for a column from its Add task row', async () => {
    const user = userEvent.setup();
    stubApi();
    renderBoard();
    const done = await screen.findByRole('region', { name: 'Done' });
    await within(done).findByText('Revisar diseño de la landing');

    await user.click(within(done).getByRole('button', { name: 'Add task to Done' }));

    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(dialog).getByText('Adds it to Done.')).toBeInTheDocument();
  });
});
