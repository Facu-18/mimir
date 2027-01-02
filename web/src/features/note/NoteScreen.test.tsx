import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_STORAGE_KEY } from '@/features/settings/use-settings';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import { queryKeys } from '@/lib/api/query-keys';
import { PREFERENCES_STORAGE_KEY } from '@/lib/preferences';
import { noteText, noteView, pressInNote, replaceNoteText, selectInNote, typeInNote } from './note-editor-testing';
import { NoteScreen } from './NoteScreen';

const CONTENT = 'Mañana tengo que implementar la feature. El jueves debo ajustar el frontend de Darío.';
const SELECTED = 'ajustar el frontend de Darío';

const stamp = { createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:42:00.000Z' };
const project = { ...stamp, id: 'p1', name: 'Personal notes', description: null, emoji: '📝', isFavorite: true, archivedAt: null };
const note = { ...stamp, id: 'n1', projectId: 'p1', title: 'Personal notes', content: CONTENT, revision: 2, lastAnalyzedRevision: 2 };
const taskBase = { ...stamp, projectId: 'p1', description: null, dueDate: null, dueTime: null, priority: null, manuallyEditedAt: null };
const FIRST_EXCERPT = 'Implementar la feature';
const noteTasks = [
  { ...taskBase, id: 't1', title: 'Implementar la feature', status: 'PENDING', source: 'AI', links: [{ noteId: 'n1', sourceExcerpt: FIRST_EXCERPT }] },
  { ...taskBase, id: 't2', title: 'Ajustar frontend de Darío', status: 'PENDING', source: 'AI', links: [{ noteId: 'n1', sourceExcerpt: SELECTED }] },
];
/** A project task no note produced: it belongs on the board, not in this note's inspector. */
const unlinkedTask = { ...taskBase, id: 't3', title: 'Pagar el alquiler', status: 'PENDING', source: 'MANUAL', links: [] };
const tasks = [...noteTasks, unlinkedTask];
const suggestion = {
  id: 's1',
  noteId: 'n1',
  taskId: 't2',
  taskTitle: 'Ajustar frontend de Darío',
  kind: 'UPDATE',
  changes: { dueDate: '2026-11-26' },
  reason: 'The note says "el jueves".',
  sourceExcerpt: SELECTED,
  status: 'PENDING',
  createdAt: stamp.createdAt,
  resolvedAt: null,
};

const IDEA_TEXT = 'Probar una vista más compacta del panel.';
const idea = {
  id: 'i1',
  noteId: 'n1',
  text: IDEA_TEXT,
  sourceExcerpt: 'Idea: probar una vista más compacta del panel',
  status: 'KEPT',
  taskId: null,
  ...stamp,
};

type Route = (body: unknown) => { status: number; body: unknown };
let routes: Record<string, Route>;
let calls: { key: string; body: unknown }[];

function json(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  calls = [];
  routes = {
    'GET /api/projects': () => ({ status: 200, body: { data: [project] } }),
    'GET /api/projects/p1/notes': () => ({ status: 200, body: { data: [note] } }),
    'GET /api/projects/p1/tasks': () => ({ status: 200, body: { data: tasks } }),
    'GET /api/notes/n1/tasks': () => ({ status: 200, body: { data: noteTasks } }),
    'GET /api/ai/info': () => ({ status: 200, body: { provider: 'anthropic', model: 'claude-haiku-5-5' } }),
    'GET /api/notes/n1/suggestions': () => ({ status: 200, body: { data: [suggestion] } }),
    'POST /api/suggestions/s1/accept': () => ({ status: 200, body: { ...suggestion, status: 'ACCEPTED' } }),
    'POST /api/suggestions/s1/reject': () => ({ status: 200, body: { ...suggestion, status: 'REJECTED' } }),
    'GET /api/notes/n1/ideas': () => ({ status: 200, body: { data: [] } }),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      const key = `${init?.method ?? 'GET'} ${String(input)}`;
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ key, body });
      const route = routes[key];
      if (!route) return Promise.resolve(json(404, { error: { code: 'ROUTE_NOT_FOUND', message: key } }));
      const response = route(body);
      return Promise.resolve(json(response.status, response.body));
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

/** Stands in for the shell toolbar: its subtitle and primary action. */
function ToolbarProbe() {
  const { subtitle, primaryAction } = useToolbarConfig();
  return (
    <>
      <p data-testid="subtitle">{subtitle}</p>
      {primaryAction ? (
        <button type="button" disabled={primaryAction.disabled} onClick={primaryAction.onClick}>
          {primaryAction.label}
        </button>
      ) : null}
    </>
  );
}

function renderScreen({ strict = false, seed }: { strict?: boolean; seed?: (client: QueryClient) => void } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed?.(client);
  const tree = (
    <QueryClientProvider client={client}>
      <MotionConfig transition={{ duration: 0 }} reducedMotion="always">
        <ToolbarProvider>
          <ToolbarProbe />
          <NoteScreen projectId="p1" />
        </ToolbarProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

async function selectText(text: string) {
  const editor = await screen.findByRole('textbox', { name: 'Note' });
  const start = CONTENT.indexOf(text);
  selectInNote(start, start + text.length, editor);
  fireEvent.mouseUp(editor);
  return start;
}

describe('NoteScreen', () => {
  it('lists only the tasks linked to this note and counts them', async () => {
    renderScreen();
    const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });

    expect(await within(inspector).findByText('Implementar la feature')).toBeInTheDocument();
    expect(within(inspector).getByText('Ajustar frontend de Darío')).toBeInTheDocument();
    // Wait for the project tasks too, so the unlinked one had its chance to show up.
    await waitFor(() => expect(calls.some((call) => call.key === 'GET /api/projects/p1/tasks')).toBe(true));
    expect(within(inspector).queryByText('Pagar el alquiler')).not.toBeInTheDocument();
    expect(screen.getByText('2 tasks')).toBeInTheDocument();
  });

  it('underlines the source excerpt of every linked task', async () => {
    routes['GET /api/notes/n1/suggestions'] = () => ({ status: 200, body: { data: [] } });
    renderScreen();
    await screen.findByRole('textbox', { name: 'Note' });

    await waitFor(() => {
      const underlined = [...screen.getByTestId('note-editor').querySelectorAll('[class*="excerpt"]')].map((node) => node.textContent);
      expect(underlined).toEqual(['implementar la feature', SELECTED]);
    });
  });

  it('credits Mimir under the heading, never the model', async () => {
    renderScreen();
    const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });

    expect(await within(inspector).findByText('Extracted by Mimir · review anytime')).toBeInTheDocument();
    expect(within(inspector).queryByText(/Claude|Haiku|Qwen/)).not.toBeInTheDocument();
  });

  it('keeps a task created by hand visible under "Added manually"', async () => {
    const created = { ...taskBase, id: 't9', title: 'Comprar cajas', status: 'PENDING', source: 'MANUAL', links: [] };
    routes['POST /api/projects/p1/tasks'] = () => ({ status: 201, body: created });
    renderScreen();
    const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });
    await within(inspector).findByText('Implementar la feature');

    await userEvent.click(within(inspector).getByRole('button', { name: 'New Task' }));
    await userEvent.type(within(inspector).getByRole('textbox', { name: 'New task title' }), 'Comprar cajas{Enter}');

    const manual = await within(inspector).findByRole('group', { name: 'Added manually' });
    expect(within(manual).getByText('Comprar cajas')).toBeInTheDocument();
    expect(calls.find((call) => call.key === 'POST /api/projects/p1/tasks')?.body).toEqual({ title: 'Comprar cajas' });
    // The note list still counts only the linked tasks.
    expect(screen.getByText('2 tasks')).toBeInTheDocument();
  });

  it('opens the new task field from the panel’s Add task button', async () => {
    renderScreen();
    const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });
    await within(inspector).findByText('Implementar la feature');

    await userEvent.click(within(inspector).getByRole('button', { name: 'Add task' }));

    expect(within(inspector).getByRole('textbox', { name: 'New task title' })).toHaveFocus();
  });

  describe('task filter', () => {
    const manualLinked = {
      ...taskBase,
      id: 't4',
      title: 'Llamar a Darío',
      status: 'IN_PROGRESS',
      source: 'MANUAL',
      links: [{ noteId: 'n1', sourceExcerpt: 'Darío' }],
    };

    beforeEach(() => {
      routes['GET /api/notes/n1/tasks'] = () => ({
        status: 200,
        body: { data: [noteTasks[0], { ...noteTasks[1], status: 'COMPLETED' }, manualLinked] },
      });
    });

    async function openFilter() {
      const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });
      await within(inspector).findByText('Ajustar frontend de Darío');
      const button = within(inspector).getByRole('button', { name: 'Filter tasks' });
      await userEvent.click(button);
      return { inspector, button, menu: screen.getByRole('menu', { name: 'Filter tasks' }) };
    }

    it('opens a menu with the status and source filters', async () => {
      renderScreen();
      const { button, menu } = await openFilter();

      expect(button).toHaveAttribute('aria-haspopup', 'menu');
      expect(button).toHaveAttribute('aria-expanded', 'true');
      const options = within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent?.replace('✓', ''));
      expect(options).toEqual(['All', 'To do', 'In progress', 'Done', 'Any', 'Mimir', 'Manual']);
      expect(within(menu).getByRole('menuitemradio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
      expect(within(menu).getByRole('menuitemradio', { name: 'Any' })).toHaveAttribute('aria-checked', 'true');
      expect(button).not.toHaveAttribute('data-active');
    });

    it('shows only completed tasks with "Done" and marks the button active', async () => {
      renderScreen();
      const { inspector, button, menu } = await openFilter();

      await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Done' }));

      await waitFor(() => expect(within(inspector).queryByText('Implementar la feature')).not.toBeInTheDocument());
      expect(within(inspector).queryByText('Llamar a Darío')).not.toBeInTheDocument();
      expect(within(inspector).getByText('Ajustar frontend de Darío')).toBeInTheDocument();
      expect(button).toHaveAttribute('data-active', 'true');
    });

    it('shows only the tasks Mimir created with Source "Mimir"', async () => {
      renderScreen();
      const { inspector, menu } = await openFilter();

      await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Mimir' }));

      await waitFor(() => expect(within(inspector).queryByText('Llamar a Darío')).not.toBeInTheDocument());
      expect(within(inspector).getByText('Implementar la feature')).toBeInTheDocument();
      expect(within(inspector).getByText('Ajustar frontend de Darío')).toBeInTheDocument();
    });

    it('says when nothing matches, clears the filter, and leaves suggestions alone', async () => {
      renderScreen();
      const { inspector, button, menu } = await openFilter();
      await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Done' }));
      await userEvent.click(button);
      await userEvent.click(within(screen.getByRole('menu', { name: 'Filter tasks' })).getByRole('menuitemradio', { name: 'Manual' }));

      expect(await within(inspector).findByText('No tasks match the filter')).toBeInTheDocument();
      await waitFor(() => expect(within(inspector).queryByText('Implementar la feature')).not.toBeInTheDocument());
      expect(screen.getByRole('region', { name: 'Suggestion for Ajustar frontend de Darío' })).toBeInTheDocument();

      await userEvent.click(within(inspector).getByRole('button', { name: 'Clear filter' }));

      expect(await within(inspector).findByText('Implementar la feature')).toBeInTheDocument();
      expect(within(inspector).getByText('Llamar a Darío')).toBeInTheDocument();
      expect(within(inspector).queryByText('No tasks match the filter')).not.toBeInTheDocument();
      expect(button).not.toHaveAttribute('data-active');
    });

    it('filters the tasks added manually in this session too', async () => {
      routes['POST /api/projects/p1/tasks'] = () => ({
        status: 201,
        body: { ...taskBase, id: 't9', title: 'Comprar café', status: 'PENDING', source: 'MANUAL', links: [] },
      });
      renderScreen();
      const inspector = await screen.findByRole('complementary', { name: 'Tasks from this note' });
      await within(inspector).findByText('Implementar la feature');
      await userEvent.click(within(inspector).getByRole('button', { name: 'Add task' }));
      await userEvent.type(within(inspector).getByRole('textbox', { name: 'New task title' }), 'Comprar café{Enter}');
      expect(await within(inspector).findByText('Comprar café')).toBeInTheDocument();

      await userEvent.click(within(inspector).getByRole('button', { name: 'Filter tasks' }));
      await userEvent.click(within(screen.getByRole('menu', { name: 'Filter tasks' })).getByRole('menuitemradio', { name: 'Done' }));

      await waitFor(() => expect(within(inspector).queryByText('Comprar café')).not.toBeInTheDocument());
    });
  });

  it('shows the note and its linked tasks', async () => {
    renderScreen();

    expect(noteText(await screen.findByRole('textbox', { name: 'Note' }))).toBe(CONTENT);
    const inspector = screen.getByRole('complementary', { name: 'Tasks from this note' });
    expect(await within(inspector).findByText('Implementar la feature')).toBeInTheDocument();
  });

  it('accepts a suggestion, removes its card, and refreshes the tasks', async () => {
    renderScreen();
    const card = await screen.findByRole('region', { name: 'Suggestion for Ajustar frontend de Darío' });
    expect(within(card).getByText(/^Date → Thu, Nov 26(, 2026)?$/)).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('button', { name: /Accept/ }));

    await waitFor(() => expect(screen.queryByRole('region', { name: /Suggestion for/ })).not.toBeInTheDocument());
    expect(calls.some((call) => call.key === 'POST /api/suggestions/s1/accept')).toBe(true);
    await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/projects/p1/tasks').length).toBeGreaterThan(1));
    await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/notes/n1/tasks').length).toBeGreaterThan(1));
  });

  it('dismisses a suggestion by rejecting it', async () => {
    renderScreen();
    const card = await screen.findByRole('region', { name: 'Suggestion for Ajustar frontend de Darío' });

    await userEvent.click(within(card).getByRole('button', { name: 'Dismiss' }));

    await waitFor(() => expect(screen.queryByRole('region', { name: /Suggestion for/ })).not.toBeInTheDocument());
    expect(calls.some((call) => call.key === 'POST /api/suggestions/s1/reject')).toBe(true);
  });

  it('opens Ask Mimir on a selection and sends the instruction with selectionStart', async () => {
    routes['POST /api/notes/n1/instruct'] = () => ({
      status: 200,
      body: { status: 'applied', runId: 'r1', revision: 2, scope: ['t2'], created: 0, updated: 1, suggested: 0 },
    });
    renderScreen();
    const start = await selectText(SELECTED);

    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });
    expect(within(popover).getByText(SELECTED)).toBeInTheDocument();
    expect(screen.getByTestId('subtitle')).toHaveTextContent('Waiting for your instruction…');

    await userEvent.type(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Ponele fecha{Enter}');

    expect(await within(popover).findByText('Applied change')).toBeInTheDocument();
    expect(within(popover).getByText('Ajustar frontend de Darío')).toBeInTheDocument();
    expect(within(popover).getByText('1 task updated')).toBeInTheDocument();
    const instruct = calls.find((call) => call.key === 'POST /api/notes/n1/instruct');
    expect(instruct?.body).toEqual({ selection: SELECTED, selectionStart: start, instruction: 'Ponele fecha', baseRevision: 2 });
    // The changed row is highlighted and the others fade.
    const inspector = screen.getByRole('complementary', { name: 'Tasks from this note' });
    expect(within(inspector).getByText('Ajustar frontend de Darío').closest('[data-state]')).toHaveAttribute('data-state', 'linked');
    expect(within(inspector).getByText('Implementar la feature').closest('[data-state]')).toHaveAttribute('data-dimmed', 'true');
  });

  it('writes the corrected fragment into the note when Mimir rewrites the selection', async () => {
    const fragment = 'El jueves debo ajustar el frontend de Darío';
    routes['POST /api/notes/n1/instruct'] = () => ({
      status: 200,
      body: {
        status: 'applied',
        runId: 'r1',
        revision: 2,
        scope: ['t2'],
        created: 0,
        updated: 1,
        suggested: 0,
        selectionRewrite: 'El miércoles debo ajustar el frontend de Darío',
      },
    });
    renderScreen();
    await selectText(fragment);
    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await userEvent.type(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Era el miércoles{Enter}');

    expect(await within(popover).findByText('1 task updated · note text corrected')).toBeInTheDocument();
    expect(noteText()).toBe('Mañana tengo que implementar la feature. El miércoles debo ajustar el frontend de Darío.');
  });

  it('leaves the note alone when the instruction does not rewrite the text', async () => {
    routes['POST /api/notes/n1/instruct'] = () => ({
      status: 200,
      body: { status: 'applied', runId: 'r1', revision: 2, scope: ['t2'], created: 0, updated: 1, suggested: 0, selectionRewrite: null },
    });
    renderScreen();
    await selectText(SELECTED);
    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await userEvent.type(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Es urgente{Enter}');

    expect(await within(popover).findByText('1 task updated')).toBeInTheDocument();
    expect(noteText()).toBe(CONTENT);
  });

  it('clears the note text from the note menu and keeps its tasks', async () => {
    renderScreen();
    await screen.findByRole('textbox', { name: 'Note' });

    await userEvent.click(screen.getByRole('button', { name: 'More note actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Clear note' }));

    expect(noteText()).toBe('');
    const inspector = screen.getByRole('complementary', { name: 'Tasks from this note' });
    expect(within(inspector).getByText('Ajustar frontend de Darío')).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'POST /api/notes/n1/reset')).toBe(false);
  });

  it('starts the note over after confirming, deleting its tasks', async () => {
    routes['POST /api/notes/n1/reset'] = () => {
      routes['GET /api/notes/n1/tasks'] = () => ({ status: 200, body: { data: [] } });
      return { status: 200, body: { ...note, content: '', revision: 3, lastAnalyzedRevision: 3, deletedTasks: 2 } };
    };
    renderScreen();
    await screen.findByRole('textbox', { name: 'Note' });

    await userEvent.click(screen.getByRole('button', { name: 'More note actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Start over…' }));
    expect(screen.getByText('Delete the text and the 2 tasks from this note?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete and start over' }));

    await waitFor(() => expect(noteText()).toBe(''));
    expect(calls.find((call) => call.key === 'POST /api/notes/n1/reset')?.body).toEqual({ baseRevision: 2 });
    const inspector = screen.getByRole('complementary', { name: 'Tasks from this note' });
    await waitFor(() => expect(within(inspector).queryByText('Ajustar frontend de Darío')).not.toBeInTheDocument());
  });

  it('keeps the note when starting over is cancelled', async () => {
    renderScreen();
    await screen.findByRole('textbox', { name: 'Note' });

    await userEvent.click(screen.getByRole('button', { name: 'More note actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Start over…' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cancel' }));

    expect(noteText()).toBe(CONTENT);
    expect(calls.some((call) => call.key === 'POST /api/notes/n1/reset')).toBe(false);
  });

  it('shows the AI failure (502) in the popover without losing the note', async () => {
    routes['POST /api/notes/n1/instruct'] = () => ({ status: 502, body: { error: { code: 'AI_PROVIDER_ERROR', message: 'down' } } });
    renderScreen();
    await selectText(SELECTED);
    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await userEvent.type(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Ponele fecha{Enter}');

    expect(await within(popover).findByRole('alert')).toHaveTextContent('Mimir is unavailable right now');
    expect(noteText()).toBe(CONTENT);
  });

  it('keeps the focus in the note while Ask Mimir is shown', async () => {
    renderScreen();
    await selectText(SELECTED);

    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });

    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus();
    expect(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' })).not.toHaveFocus();
  });

  it('deletes the whole selection with Backspace while Ask Mimir is shown, and closes it', async () => {
    renderScreen();
    await selectText(SELECTED);
    await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await pressInNote('{Backspace}');

    expect(noteText()).toBe(CONTENT.replace(SELECTED, ''));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask Mimir' })).not.toBeInTheDocument());
  });

  it('replaces the selection with typed text while Ask Mimir is shown, and closes it', async () => {
    renderScreen();
    const start = await selectText(SELECTED);
    await screen.findByRole('dialog', { name: 'Ask Mimir' });

    const view = noteView();
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: 'x' }, selection: { anchor: from + 1 }, userEvent: 'input.type' });

    expect(noteText()).toBe(`${CONTENT.slice(0, start)}x${CONTENT.slice(start + SELECTED.length)}`);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask Mimir' })).not.toBeInTheDocument());
  });

  it('closes Ask Mimir when the selection collapses', async () => {
    renderScreen();
    const start = await selectText(SELECTED);
    await screen.findByRole('dialog', { name: 'Ask Mimir' });

    selectInNote(start);

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask Mimir' })).not.toBeInTheDocument());
  });

  it('closes Ask Mimir with Escape', async () => {
    renderScreen();
    await selectText(SELECTED);
    await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask Mimir' })).not.toBeInTheDocument());
  });

  it('analyzes on "Generate tasks" and shows a 502 gracefully', async () => {
    routes['POST /api/notes/n1/analyze'] = () => ({ status: 502, body: { error: { code: 'AI_PROVIDER_ERROR', message: 'down' } } });
    renderScreen();
    await screen.findByRole('textbox', { name: 'Note' });

    await userEvent.click(screen.getByRole('button', { name: 'Generate tasks' }));

    expect(await screen.findByRole('region', { name: 'Analysis paused' })).toHaveTextContent('Mimir couldn’t analyze the note');
    expect(screen.getByTestId('subtitle')).toHaveTextContent('Saved · Mimir couldn’t analyze the note');
    // Nothing changed, so no save request was needed.
    expect(calls.some((call) => call.key === 'PUT /api/notes/n1/content')).toBe(false);
  });

  it('saves an edit on blur with baseRevision, then analyzes', async () => {
    routes['PUT /api/notes/n1/content'] = (body) => ({
      status: 200,
      body: { ...note, content: (body as { content: string }).content, revision: 3, changed: true },
    });
    routes['POST /api/notes/n1/analyze'] = () => ({ status: 200, body: { status: 'skipped', reason: 'unchanged', revision: 3 } });
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });

    await typeInNote(' Hola', { element: editor });
    fireEvent.blur(editor);

    await waitFor(() => expect(calls.some((call) => call.key === 'POST /api/notes/n1/analyze')).toBe(true));
    const put = calls.find((call) => call.key === 'PUT /api/notes/n1/content');
    expect(put?.body).toEqual({ content: `${CONTENT} Hola`, baseRevision: 2 });
  });

  it('creates exactly one note for a project without notes, even under StrictMode', async () => {
    let notes: unknown[] = [];
    routes['GET /api/projects/p1/notes'] = () => ({ status: 200, body: { data: notes } });
    routes['POST /api/projects/p1/notes'] = () => {
      notes = [note];
      return { status: 201, body: note };
    };
    // Other screens (the gallery) cache each project's notes, so the note is missing on the first render.
    renderScreen({
      strict: true,
      seed: (client) => {
        client.setQueryData(queryKeys.projects.list({}), [project]);
        client.setQueryData(queryKeys.notes.byProject('p1'), []);
      },
    });

    await screen.findByRole('textbox', { name: 'Note' });
    // Give a second (duplicate) effect run every chance to fire its request.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.filter((call) => call.key === 'POST /api/projects/p1/notes')).toHaveLength(1);
  });

  it('autosaves after the delay chosen in Settings, not after 10 s', async () => {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ analyzeDelaySeconds: 30 }));
    routes['PUT /api/notes/n1/content'] = (body) => ({
      status: 200,
      body: { ...note, content: (body as { content: string }).content, revision: 3, changed: true },
    });
    routes['POST /api/notes/n1/analyze'] = () => ({ status: 200, body: { status: 'skipped', reason: 'unchanged', revision: 3 } });
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });

    vi.useFakeTimers();
    replaceNoteText(`${CONTENT} Hola`, editor);
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(calls.some((call) => call.key === 'PUT /api/notes/n1/content')).toBe(false);

    await act(async () => vi.advanceTimersByTime(20_000));
    vi.useRealTimers();
    await waitFor(() => expect(calls.some((call) => call.key === 'PUT /api/notes/n1/content')).toBe(true));
  });

  it('saves now and generates tasks on Ctrl+S, without the browser save dialog', async () => {
    routes['PUT /api/notes/n1/content'] = (body) => ({
      status: 200,
      body: { ...note, content: (body as { content: string }).content, revision: 3, changed: true },
    });
    routes['POST /api/notes/n1/analyze'] = () => ({ status: 200, body: { status: 'skipped', reason: 'unchanged', revision: 3 } });
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });
    replaceNoteText(`${CONTENT} Hola`, editor);

    const allowed = fireEvent.keyDown(editor, { key: 's', ctrlKey: true });

    expect(allowed).toBe(false);
    await waitFor(() => expect(calls.some((call) => call.key === 'POST /api/notes/n1/analyze')).toBe(true));
    expect(calls.find((call) => call.key === 'PUT /api/notes/n1/content')?.body).toEqual({ content: `${CONTENT} Hola`, baseRevision: 2 });
  });

  it('runs "Generate tasks" on Cmd+S even when the note has no unsaved edit', async () => {
    routes['POST /api/notes/n1/analyze'] = () => ({ status: 200, body: { status: 'skipped', reason: 'unchanged', revision: 2 } });
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });

    fireEvent.keyDown(editor, { key: 's', metaKey: true });

    await waitFor(() => expect(calls.some((call) => call.key === 'POST /api/notes/n1/analyze')).toBe(true));
    expect(calls.some((call) => call.key === 'PUT /api/notes/n1/content')).toBe(false);
  });

  it('autocorrects the note as you type', async () => {
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });

    await typeInNote(' ok  ,', { element: editor });
    await waitFor(() => expect(noteText(editor)).toBe(`${CONTENT} Ok,`));
  });

  describe('kept ideas', () => {
    beforeEach(() => {
      routes['GET /api/notes/n1/ideas'] = () => ({ status: 200, body: { data: [idea] } });
    });

    it('shows a "Kept as idea" card for each kept idea and counts it in the note meta', async () => {
      renderScreen();
      const card = await screen.findByRole('region', { name: 'Kept as idea' });

      expect(within(card).getByText(`“${IDEA_TEXT}”`)).toBeInTheDocument();
      expect(within(card).getByRole('button', { name: 'Convert to task' })).toBeInTheDocument();
      expect(within(card).getByRole('button', { name: 'Dismiss idea' })).toBeInTheDocument();
      expect(await screen.findByText('2 tasks · 1 idea')).toBeInTheDocument();
      expect(calls.find((call) => call.key.startsWith('GET /api/notes/n1/ideas'))?.key).toBe('GET /api/notes/n1/ideas');
    });

    it('counts several ideas in the plural', async () => {
      routes['GET /api/notes/n1/ideas'] = () => ({ status: 200, body: { data: [idea, { ...idea, id: 'i2', text: 'Otra idea' }] } });
      renderScreen();

      expect(await screen.findByText('2 tasks · 2 ideas')).toBeInTheDocument();
      expect(screen.getAllByRole('region', { name: 'Kept as idea' })).toHaveLength(2);
    });

    it('converts an idea to a task, removes its card, and refreshes the tasks', async () => {
      const task = { ...taskBase, id: 't7', title: IDEA_TEXT, status: 'PENDING', source: 'MANUAL', links: [{ noteId: 'n1', sourceExcerpt: idea.sourceExcerpt }] };
      routes['POST /api/ideas/i1/convert'] = () => {
        routes['GET /api/notes/n1/ideas'] = () => ({ status: 200, body: { data: [] } });
        return { status: 200, body: { idea: { ...idea, status: 'CONVERTED', taskId: 't7' }, task } };
      };
      renderScreen();
      const card = await screen.findByRole('region', { name: 'Kept as idea' });
      await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/notes/n1/tasks')).toHaveLength(1));

      await userEvent.click(within(card).getByRole('button', { name: 'Convert to task' }));

      await waitFor(() => expect(screen.queryByRole('region', { name: 'Kept as idea' })).not.toBeInTheDocument());
      expect(calls.some((call) => call.key === 'POST /api/ideas/i1/convert')).toBe(true);
      await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/notes/n1/tasks').length).toBeGreaterThan(1));
      await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/notes/n1/ideas').length).toBeGreaterThan(1));
      expect(screen.getByText('2 tasks')).toBeInTheDocument();
    });

    it('dismisses an idea and removes its card', async () => {
      routes['POST /api/ideas/i1/dismiss'] = () => ({ status: 200, body: { ...idea, status: 'DISMISSED' } });
      renderScreen();
      const card = await screen.findByRole('region', { name: 'Kept as idea' });

      await userEvent.click(within(card).getByRole('button', { name: 'Dismiss idea' }));

      await waitFor(() => expect(screen.queryByRole('region', { name: 'Kept as idea' })).not.toBeInTheDocument());
      expect(calls.some((call) => call.key === 'POST /api/ideas/i1/dismiss')).toBe(true);
    });

    it('brings the card back and says so when converting fails', async () => {
      routes['POST /api/ideas/i1/convert'] = () => ({ status: 409, body: { error: { code: 'IDEA_RESOLVED', message: 'resolved' } } });
      renderScreen();
      const card = await screen.findByRole('region', { name: 'Kept as idea' });

      await userEvent.click(within(card).getByRole('button', { name: 'Convert to task' }));

      expect(await screen.findByRole('region', { name: 'Idea not changed' })).toHaveTextContent('This idea was already handled');
      expect(screen.getByRole('region', { name: 'Kept as idea' })).toBeInTheDocument();
    });

    it('refreshes the ideas after an analysis', async () => {
      routes['POST /api/notes/n1/analyze'] = () => ({
        status: 200,
        body: { status: 'applied', runId: 'r1', revision: 2, created: 0, updated: 0, suggested: 0 },
      });
      renderScreen();
      await screen.findByRole('region', { name: 'Kept as idea' });
      expect(calls.filter((call) => call.key === 'GET /api/notes/n1/ideas')).toHaveLength(1);

      await userEvent.click(screen.getByRole('button', { name: 'Generate tasks' }));

      await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/notes/n1/ideas').length).toBeGreaterThan(1));
    });
  });

  it('leaves the note as typed when Autocorrect is off in Settings', async () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ autocorrect: false }));
    renderScreen();
    const editor = await screen.findByRole('textbox', { name: 'Note' });

    await typeInNote(' ok  ,', { element: editor });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(noteText(editor)).toBe(`${CONTENT} ok  ,`);
  });
});
