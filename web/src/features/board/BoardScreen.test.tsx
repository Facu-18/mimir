import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** A small in-memory API: PATCH and DELETE on a task change what later GETs return. */
function stubApi() {
  const store: Record<string, Record<string, unknown>[]> = Object.fromEntries(
    Object.entries(tasksByProject).map(([projectId, list]) => [projectId, list.map((item) => ({ ...(item as object) }))]),
  );
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const respond = (body: unknown, status = 200) =>
      Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status: body === null ? 204 : status }));

    if (url === '/api/projects') return respond({ data: projects });
    const tasks = /^\/api\/projects\/([^/]+)\/tasks$/.exec(url);
    if (tasks?.[1]) return respond({ data: store[tasks[1]] ?? [] });
    if (/^\/api\/projects\/([^/]+)\/notes$/.test(url)) return respond({ data: [] });
    const one = /^\/api\/tasks\/([^/]+)$/.exec(url)?.[1];
    const list = Object.values(store).find((items) => items.some((item) => item.id === one));
    const index = list?.findIndex((item) => item.id === one) ?? -1;
    if (list && index >= 0 && method === 'PATCH') {
      list[index] = { ...list[index], ...(JSON.parse(String(init?.body)) as object) };
      return respond(list[index]);
    }
    if (list && index >= 0 && method === 'DELETE') {
      list.splice(index, 1);
      return respond(null);
    }
    return respond({ error: { code: 'NOT_FOUND', message: 'no' } }, 404);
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

  describe('task details', () => {
    const cardOf = async (title: string) => (await screen.findByText(title)).closest('li') as HTMLElement;
    const TITLE = 'Generar QR firmado por viaje';

    it('opens a modal task dialog from a card click, named by the task title, with its property grid', async () => {
      const user = userEvent.setup();
      stubApi();
      renderBoard();

      await user.click(await cardOf(TITLE));

      const dialog = await screen.findByRole('dialog', { name: TITLE });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      // A side sheet from the right, over the board (S9), not a centered modal.
      expect(dialog).toHaveAttribute('data-side', 'right');
      expect(dialog).toHaveFocus();
      expect(within(dialog).getByRole('textbox', { name: 'Title' })).toHaveValue(TITLE);
      expect(within(dialog).getByRole('button', { name: 'Status' })).toHaveTextContent('In progress');
      expect(within(dialog).getByRole('button', { name: 'Priority' })).toHaveTextContent('None');
      for (const label of ['Status', 'Priority', 'Date', 'Time', 'Project']) {
        expect(within(dialog).getByText(label, { selector: '[data-property-label]' })).toBeInTheDocument();
      }
      expect(within(dialog).getAllByText('Express QR trip').length).toBeGreaterThan(0);
      expect(within(dialog).getByText('Manual task')).toBeInTheDocument();
      expect(within(dialog).getByRole('textbox', { name: 'Description' })).toBeInTheDocument();
    });

    it('marks an AI task with the Created by Mimir badge', async () => {
      const user = userEvent.setup();
      stubApi();
      renderBoard();

      await user.click(await cardOf('Implementar viaje express con QR'));

      const dialog = await screen.findByRole('dialog', { name: 'Implementar viaje express con QR' });
      expect(within(dialog).getByText('Created by Mimir')).toBeInTheDocument();
    });

    it('opens the task dialog with Enter on a focused card', async () => {
      const user = userEvent.setup();
      stubApi();
      renderBoard();
      const card = await cardOf(TITLE);

      card.focus();
      await user.keyboard('{Enter}');

      expect(await screen.findByRole('dialog', { name: TITLE })).toBeInTheDocument();
    });

    it('updates the board card when the title is edited in the dialog', async () => {
      const user = userEvent.setup();
      const fetchMock = stubApi();
      renderBoard();
      await user.click(await cardOf(TITLE));
      const title = within(await screen.findByRole('dialog', { name: TITLE })).getByRole('textbox', { name: 'Title' });

      await user.clear(title);
      await user.type(title, 'QR firmado listo{Enter}');

      const progress = screen.getByRole('region', { name: 'In progress' });
      await within(progress).findByText('QR firmado listo');
      expect(within(progress).queryByText(TITLE)).not.toBeInTheDocument();
      expect(await screen.findByRole('dialog', { name: 'QR firmado listo' })).toBeInTheDocument();
      const patches = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
      expect(patches.map(([url, init]) => [String(url), JSON.parse(String(init?.body))])).toEqual([
        ['/api/tasks/t4', { title: 'QR firmado listo' }],
      ]);
    });

    it('moves the card to another column when the status is changed in the dialog', async () => {
      const user = userEvent.setup();
      const fetchMock = stubApi();
      renderBoard();
      await user.click(await cardOf(TITLE));
      const dialog = await screen.findByRole('dialog', { name: TITLE });

      await user.click(within(dialog).getByRole('button', { name: 'Status' }));
      await user.click(within(dialog).getByRole('menuitemradio', { name: 'Done' }));

      await within(screen.getByRole('region', { name: 'Done' })).findByText(TITLE);
      expect(within(screen.getByRole('region', { name: 'In progress' })).queryByText(TITLE)).not.toBeInTheDocument();
      const patches = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
      expect(patches.map(([url, init]) => [String(url), JSON.parse(String(init?.body))])).toEqual([
        ['/api/tasks/t4', { status: 'COMPLETED' }],
      ]);
    });

    it('closes with the close button, a backdrop click, and Escape, returning focus to the card', async () => {
      const user = userEvent.setup();
      stubApi();
      renderBoard();
      const card = await cardOf(TITLE);

      await user.click(card);
      await user.click(within(await screen.findByRole('dialog', { name: TITLE })).getByRole('button', { name: 'Close task details' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: TITLE })).not.toBeInTheDocument());
      expect(card).toHaveFocus();

      await user.click(card);
      await screen.findByRole('dialog', { name: TITLE });
      await user.click(screen.getByTestId('board-task-backdrop'));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: TITLE })).not.toBeInTheDocument());
      expect(card).toHaveFocus();

      await user.click(card);
      await screen.findByRole('dialog', { name: TITLE });
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: TITLE })).not.toBeInTheDocument());
      expect(card).toHaveFocus();
    });

    it('keeps the dialog open when Escape reverts a title edit', async () => {
      const user = userEvent.setup();
      const fetchMock = stubApi();
      renderBoard();
      await user.click(await cardOf(TITLE));
      const dialog = await screen.findByRole('dialog', { name: TITLE });
      const title = within(dialog).getByRole('textbox', { name: 'Title' });

      await user.click(title);
      await user.type(title, ' draft');
      await user.keyboard('{Escape}');

      expect(title).toHaveValue(TITLE);
      expect(screen.getByRole('dialog', { name: TITLE })).toBeInTheDocument();
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')).toEqual([]);
    });

    it('closes after the task is deleted from the dialog, and removes its card', async () => {
      const user = userEvent.setup();
      const fetchMock = stubApi();
      renderBoard();
      await user.click(await cardOf(TITLE));
      const dialog = await screen.findByRole('dialog', { name: TITLE });

      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
      await user.click(within(dialog).getByRole('button', { name: 'Delete task' }));

      expect(confirm).toHaveBeenCalledWith('Delete “Generar QR firmado por viaje”? This can’t be undone.');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE').map(([url]) => String(url))).toEqual([
        '/api/tasks/t4',
      ]);
      confirm.mockRestore();
    });

    it('does not open the details after a pointer drag', async () => {
      stubApi();
      renderBoard();
      const card = await cardOf('Generar QR firmado por viaje');

      fireEvent.pointerDown(card, { isPrimary: true, button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 60, clientY: 10 });
      // The move passed the 4px activation distance, so this is a real drag.
      expect(await screen.findByText('Picked up Generar QR firmado por viaje.')).toBeInTheDocument();
      fireEvent.pointerUp(document, { isPrimary: true, clientX: 60, clientY: 10 });
      fireEvent.click(card);

      await act(async () => undefined);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('picks a card up with Space without opening the details', async () => {
      const user = userEvent.setup();
      stubApi();
      renderBoard();
      const card = await cardOf('Generar QR firmado por viaje');

      card.focus();
      await user.keyboard(' ');
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
