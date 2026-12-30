import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import type { Task } from '@/lib/api/types';
import { TasksScreen } from './TasksScreen';

/** Chooses an option from a task property, through the same popup menu the rest of the app uses. */
function pick(property: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: property }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: option }));
}

const base = { description: null, createdAt: '2026-11-18T10:00:00.000Z', updatedAt: '2026-11-18T10:00:00.000Z' };
const projects = [
  { ...base, id: 'p1', name: 'Express QR trip', emoji: '🎟️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p2', name: 'Mobile vs web QA', emoji: '📱', isFavorite: false, archivedAt: null },
  { ...base, id: 'p3', name: 'Old', emoji: null, isFavorite: false, archivedAt: '2026-10-01T00:00:00.000Z' },
];
const notes: Record<string, unknown[]> = {
  p1: [{ ...base, id: 'n1', projectId: 'p1', title: 'Personal notes', content: '', revision: 1, lastAnalyzedRevision: 1 }],
  p2: [],
};

const task = (id: string, projectId: string, title: string, extra: Partial<Task> = {}): Task => ({
  ...base,
  id,
  projectId,
  title,
  status: 'PENDING',
  dueDate: null,
  dueTime: null,
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  ...extra,
});

/** Thursday, Nov 19 2026, as in the design. */
const NOW = new Date(2026, 10, 19, 9, 0);

function seed(): Task[] {
  return [
    task('t1', 'p1', 'Revisar propuesta del cliente', { dueDate: '2026-11-19', dueTime: '18:00', status: 'IN_PROGRESS' }),
    task('t2', 'p1', 'Implementar viaje express con QR', {
      dueDate: '2026-11-20',
      source: 'AI',
      description: 'Desarrollar la funcionalidad acordada con el cliente.',
      links: [{ noteId: 'n1', sourceExcerpt: 'Mañana tengo que implementar la nueva feature del viaje express con QR.' }],
    }),
    task('t3', 'p2', 'Verificar versión mobile vs web', { source: 'AI' }),
    task('t4', 'p2', 'Responder mail de Pablo', { status: 'COMPLETED', dueDate: '2026-11-19' }),
    task('t5', 'p3', 'Archived project task'),
  ];
}

/** A small in-memory API: PATCH and DELETE change what later GETs return. */
function stubApi(tasks: Task[] = seed()) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const respond = (body: unknown, status = 200) =>
      new Response(body === null ? null : JSON.stringify(body), { status: body === null ? 204 : status });

    if (url === '/api/projects') return respond({ data: projects });
    const list = /^\/api\/projects\/([^/]+)\/tasks$/.exec(url);
    if (list?.[1]) return respond({ data: tasks.filter((t) => t.projectId === list[1]) });
    const noteList = /^\/api\/projects\/([^/]+)\/notes$/.exec(url);
    if (noteList?.[1]) return respond({ data: notes[noteList[1]] ?? [] });
    const one = /^\/api\/tasks\/([^/]+)$/.exec(url);
    const index = tasks.findIndex((t) => t.id === one?.[1]);
    if (one && index >= 0 && method === 'PATCH') {
      const current = tasks[index] as Task;
      tasks[index] = { ...current, ...(JSON.parse(String(init?.body)) as Partial<Task>), manuallyEditedAt: '2026-11-19T11:05:00.000Z' };
      return respond(tasks[index]);
    }
    if (one && index >= 0 && method === 'DELETE') {
      tasks.splice(index, 1);
      return respond(null);
    }
    return respond({ error: { code: 'NOT_FOUND', message: 'no' } }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  const patches = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'PATCH')
      .map(([url, init]) => [String(url), JSON.parse(String(init?.body)) as unknown]);
  return { fetchMock, tasks, patches };
}

function ToolbarProbe() {
  const config = useToolbarConfig();
  return (
    <output data-testid="toolbar">
      {config.title} / {config.subtitle} / {config.primaryAction?.label}
    </output>
  );
}

function renderTasks(projectId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToolbarProvider>
        <ToolbarProbe />
        <TasksScreen now={NOW} {...(projectId && { projectId })} />
      </ToolbarProvider>
    </QueryClientProvider>,
  );
}

const group = (name: string) => screen.getByRole('region', { name });
const option = (title: string) =>
  within(screen.getByRole('listbox', { name: 'Tasks' })).getByText(title).closest('[role="option"]') as HTMLElement;

async function openTask(title: string) {
  fireEvent.click(await within(screen.getByRole('listbox', { name: 'Tasks' })).findByText(title));
  return screen.findByRole('complementary', { name: 'Task details' });
}

describe('TasksScreen', () => {
  it('lists only the picked project, with its own toolbar counts', async () => {
    stubApi();
    renderTasks('p2');

    expect(await screen.findByText('Verificar versión mobile vs web')).toBeInTheDocument();
    expect(screen.queryByText('Revisar propuesta del cliente')).not.toBeInTheDocument();
    expect(screen.getByTestId('toolbar')).toHaveTextContent('Tasks / 2 tasks / New task');
  });

  it('says so when the picked project is archived or gone', async () => {
    stubApi();
    renderTasks('p3');

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
  });

  it('groups the active projects’ open tasks by date, with the toolbar counts', async () => {
    stubApi();
    renderTasks();

    expect(await screen.findByText('Revisar propuesta del cliente')).toBeInTheDocument();
    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['Today', 'Tomorrow', 'No date']);
    expect(within(group('Today')).getByText('Thu, Nov 19')).toBeInTheDocument();
    expect(within(group('Tomorrow')).getByText('Implementar viaje express con QR')).toBeInTheDocument();
    expect(within(group('No date')).getByText('Mimir never invents a date')).toBeInTheDocument();
    expect(screen.queryByText('Archived project task')).not.toBeInTheDocument();
    expect(screen.getByTestId('toolbar')).toHaveTextContent('All tasks / 4 tasks · 2 projects / New task');
  });

  it('shows the project, the source note, and the date on each row', async () => {
    stubApi();
    renderTasks();

    await screen.findByText('Implementar viaje express con QR');
    const linked = option('Implementar viaje express con QR');
    await within(linked).findByText('Express QR trip · from “Personal notes”');
    expect(within(linked).getByTestId('task-row-date')).toHaveTextContent('Tomorrow');
    const manual = option('Revisar propuesta del cliente');
    expect(within(manual).getByText('Express QR trip')).toBeInTheDocument();
    expect(within(manual).getByTestId('task-row-date')).toHaveTextContent('Today, 18:00');
  });

  it('hides completed tasks until "Show completed" is pressed', async () => {
    stubApi();
    renderTasks();

    await screen.findByText('Revisar propuesta del cliente');
    expect(screen.queryByText('Responder mail de Pablo')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show completed (1)' }));
    expect(await screen.findByText('Responder mail de Pablo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hide completed' }));
    await waitFor(() => expect(screen.queryByText('Responder mail de Pablo')).not.toBeInTheDocument());
  });

  it('checks a task off from its row, then collapses it out of the list', async () => {
    const { patches } = stubApi();
    renderTasks();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark “Revisar propuesta del cliente” as completed' }));
    await waitFor(() => expect(patches()).toEqual([['/api/tasks/t1', { status: 'COMPLETED' }]]));
    // Still in place while the check-off plays.
    expect(screen.getByText('Revisar propuesta del cliente')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Revisar propuesta del cliente')).not.toBeInTheDocument(), { timeout: 2000 });
  });

  it('closes the details panel with its close button', async () => {
    stubApi();
    renderTasks();

    const panel = await openTask('Revisar propuesta del cliente');
    expect(within(panel).getByRole('heading', { name: 'Task details' })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Close task details' }));

    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Task details' })).not.toBeInTheDocument());
    expect(option('Revisar propuesta del cliente')).toHaveAttribute('aria-selected', 'false');
  });

  it('selects rows with a click and with the arrow keys, opening the inspector', async () => {
    stubApi();
    renderTasks();

    await openTask('Revisar propuesta del cliente');
    expect(option('Revisar propuesta del cliente')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Revisar propuesta del cliente');

    const list = screen.getByRole('listbox', { name: 'Tasks' });
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(option('Implementar viaje express con QR')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Implementar viaje express con QR');

    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect(option('Revisar propuesta del cliente')).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(list, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Task details' })).not.toBeInTheDocument());
  });

  it('saves the title on Enter and on blur, and reverts an empty title', async () => {
    const { patches } = stubApi();
    renderTasks();
    await openTask('Revisar propuesta del cliente');

    const title = screen.getByRole('textbox', { name: 'Title' });
    fireEvent.focus(title);
    fireEvent.change(title, { target: { value: 'Revisar la propuesta' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    fireEvent.blur(title);
    await waitFor(() => expect(patches()).toEqual([['/api/tasks/t1', { title: 'Revisar la propuesta' }]]));

    fireEvent.focus(title);
    fireEvent.change(title, { target: { value: '   ' } });
    fireEvent.blur(title);
    expect(title).toHaveValue('Revisar la propuesta');
    expect(patches()).toHaveLength(1);
  });

  it('PATCHes status, priority, and notes from the properties', async () => {
    const { patches } = stubApi();
    renderTasks();
    await openTask('Implementar viaje express con QR');

    pick('Status', 'In progress');
    pick('Priority', 'High');
    const notesField = screen.getByRole('textbox', { name: 'Notes' });
    fireEvent.focus(notesField);
    fireEvent.change(notesField, { target: { value: '' } });
    fireEvent.blur(notesField);

    await waitFor(() =>
      expect(patches()).toEqual([
        ['/api/tasks/t2', { status: 'IN_PROGRESS' }],
        ['/api/tasks/t2', { priority: 'HIGH' }],
        ['/api/tasks/t2', { description: null }],
      ]),
    );
    pick('Priority', 'None');
    await waitFor(() => expect(patches().at(-1)).toEqual(['/api/tasks/t2', { priority: null }]));
  });

  it('sets and clears the date and the time, moving the row between groups', async () => {
    const { patches } = stubApi();
    renderTasks();
    await openTask('Verificar versión mobile vs web');

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-19' } });
    await waitFor(() => expect(within(group('Today')).getByText('Verificar versión mobile vs web')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:30' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear time' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Clear time' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } });

    await waitFor(() =>
      expect(patches()).toEqual([
        ['/api/tasks/t3', { dueDate: '2026-11-19' }],
        ['/api/tasks/t3', { dueTime: '09:30' }],
        ['/api/tasks/t3', { dueTime: null }],
        ['/api/tasks/t3', { dueDate: null }],
      ]),
    );
    await waitFor(() => expect(within(group('No date')).getByText('Verificar versión mobile vs web')).toBeInTheDocument());
  });

  it('keeps the project read-only and says why', async () => {
    stubApi();
    renderTasks();
    await openTask('Revisar propuesta del cliente');

    const project = screen.getByLabelText('Project');
    expect(project.tagName).toBe('OUTPUT');
    expect(project).toHaveAttribute('title', 'Tasks can’t move to another project yet');
    expect(project).toHaveTextContent('Express QR trip');
  });

  it('shows "Source note" with the excerpt and the resolved phrase only for a linked task', async () => {
    stubApi();
    renderTasks();
    const panel = await openTask('Implementar viaje express con QR');

    const source = within(panel).getByRole('region', { name: 'Source note' });
    expect(within(source).getByText(/“Mañana tengo que implementar/)).toBeInTheDocument();
    expect(within(source).getByRole('link', { name: /Open note/ })).toHaveAttribute('href', '/projects/p1/note');
    await waitFor(() => expect(within(source).getByTestId('resolved-date')).toHaveTextContent('“Mañana” → Fri, Nov 20 · Personal notes'));

    fireEvent.click(option('Revisar propuesta del cliente'));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Source note' })).not.toBeInTheDocument());
  });

  it('omits the resolved-date line when the excerpt has no relative phrase', async () => {
    const tasks = seed();
    (tasks[1] as Task).links = [{ noteId: 'n1', sourceExcerpt: 'Implementar la feature del viaje express con QR' }];
    stubApi(tasks);
    renderTasks();
    const panel = await openTask('Implementar viaje express con QR');

    expect(within(panel).getByRole('region', { name: 'Source note' })).toBeInTheDocument();
    expect(within(panel).queryByTestId('resolved-date')).not.toBeInTheDocument();
  });

  it('shows only the activity the task’s fields prove', async () => {
    stubApi();
    renderTasks();
    const panel = await openTask('Implementar viaje express con QR');

    const activity = within(panel).getByRole('region', { name: 'Activity' });
    await within(activity).findByText('Created by Mimir from “Personal notes”');
    expect(within(activity).getAllByRole('listitem')).toHaveLength(1);
    expect(within(panel).queryByText(/won’t be overwritten/)).not.toBeInTheDocument();

    // An edit stamps manuallyEditedAt on the server, which adds "Edited by you" and the footer note.
    pick('Priority', 'Low');
    await within(activity).findByText('Edited by you');
    expect(within(activity).getAllByRole('listitem')).toHaveLength(2);
    expect(within(panel).getByText('Edited by you · won’t be overwritten by Mimir')).toBeInTheDocument();
  });

  it('says "Created by you" for a manual task', async () => {
    stubApi();
    renderTasks();
    const panel = await openTask('Revisar propuesta del cliente');
    expect(within(panel).getByText('Created by you')).toBeInTheDocument();
    expect(within(panel).queryByText(/Created by Mimir/)).not.toBeInTheDocument();
  });

  it('deletes a task only after confirming, then removes its row and closes the inspector', async () => {
    const { fetchMock } = stubApi();
    renderTasks();
    await openTask('Revisar propuesta del cliente');
    const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');

    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete task' }));
    expect(confirm).toHaveBeenCalledWith('Delete “Revisar propuesta del cliente”? This can’t be undone.');
    expect(deletes()).toHaveLength(0);

    confirm.mockReturnValueOnce(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete task' }));
    });
    await waitFor(() => expect(deletes().map(([url]) => String(url))).toEqual(['/api/tasks/t1']));
    await waitFor(() => expect(screen.queryByText('Revisar propuesta del cliente')).not.toBeInTheDocument());
    expect(screen.queryByRole('complementary', { name: 'Task details' })).not.toBeInTheDocument();
  });
});
