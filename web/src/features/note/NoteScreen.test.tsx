import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import { NoteScreen } from './NoteScreen';

const CONTENT = 'Mañana tengo que implementar la feature. El jueves debo ajustar el frontend de Darío.';
const SELECTED = 'ajustar el frontend de Darío';

const stamp = { createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:42:00.000Z' };
const project = { ...stamp, id: 'p1', name: 'Personal notes', description: null, emoji: '📝', isFavorite: true, archivedAt: null };
const note = { ...stamp, id: 'n1', projectId: 'p1', title: 'Personal notes', content: CONTENT, revision: 2, lastAnalyzedRevision: 2 };
const taskBase = { ...stamp, projectId: 'p1', description: null, dueDate: null, dueTime: null, priority: null, manuallyEditedAt: null };
const tasks = [
  { ...taskBase, id: 't1', title: 'Implementar la feature', status: 'PENDING', source: 'AI' },
  { ...taskBase, id: 't2', title: 'Ajustar frontend de Darío', status: 'PENDING', source: 'AI' },
];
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
    'GET /api/notes/n1/suggestions': () => ({ status: 200, body: { data: [suggestion] } }),
    'POST /api/suggestions/s1/accept': () => ({ status: 200, body: { ...suggestion, status: 'ACCEPTED' } }),
    'POST /api/suggestions/s1/reject': () => ({ status: 200, body: { ...suggestion, status: 'REJECTED' } }),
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
  vi.unstubAllGlobals();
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

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MotionConfig transition={{ duration: 0 }} reducedMotion="always">
        <ToolbarProvider>
          <ToolbarProbe />
          <NoteScreen projectId="p1" />
        </ToolbarProvider>
      </MotionConfig>
    </QueryClientProvider>,
  );
}

async function selectText(text: string) {
  const editor = await screen.findByRole('textbox', { name: 'Note' });
  const start = CONTENT.indexOf(text);
  (editor as HTMLTextAreaElement).setSelectionRange(start, start + text.length);
  fireEvent.mouseUp(editor);
  return start;
}

describe('NoteScreen', () => {
  it('shows the note, the project tasks, and underlines linked excerpts', async () => {
    renderScreen();

    expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveValue(CONTENT);
    const inspector = screen.getByRole('complementary', { name: 'Tasks from this note' });
    expect(await within(inspector).findByText('Implementar la feature')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('note-backdrop').querySelector('[class*="excerpt"]')).toHaveTextContent(SELECTED));
  });

  it('accepts a suggestion, removes its card, and refreshes the tasks', async () => {
    renderScreen();
    const card = await screen.findByRole('region', { name: 'Suggestion for Ajustar frontend de Darío' });
    expect(within(card).getByText('Date → Thu, Nov 26')).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('button', { name: /Accept/ }));

    await waitFor(() => expect(screen.queryByRole('region', { name: /Suggestion for/ })).not.toBeInTheDocument());
    expect(calls.some((call) => call.key === 'POST /api/suggestions/s1/accept')).toBe(true);
    await waitFor(() => expect(calls.filter((call) => call.key === 'GET /api/projects/p1/tasks').length).toBeGreaterThan(1));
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

  it('shows the AI failure (502) in the popover without losing the note', async () => {
    routes['POST /api/notes/n1/instruct'] = () => ({ status: 502, body: { error: { code: 'AI_PROVIDER_ERROR', message: 'down' } } });
    renderScreen();
    await selectText(SELECTED);
    const popover = await screen.findByRole('dialog', { name: 'Ask Mimir' });

    await userEvent.type(within(popover).getByRole('textbox', { name: 'Instruction for Mimir' }), 'Ponele fecha{Enter}');

    expect(await within(popover).findByRole('alert')).toHaveTextContent('Mimir is unavailable right now');
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(CONTENT);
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

    await userEvent.type(editor, ' Hola');
    fireEvent.blur(editor);

    await waitFor(() => expect(calls.some((call) => call.key === 'POST /api/notes/n1/analyze')).toBe(true));
    const put = calls.find((call) => call.key === 'PUT /api/notes/n1/content');
    expect(put?.body).toEqual({ content: `${CONTENT} Hola`, baseRevision: 2 });
  });
});
