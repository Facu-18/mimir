import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolbarProvider, useToolbarConfig } from '@/features/shell/toolbar/toolbar-context';
import { CalendarScreen } from './CalendarScreen';

const navigation = vi.hoisted(() => ({ pathname: '/calendar', search: '', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.search),
  useRouter: () => ({ push: navigation.push, replace: vi.fn(), prefetch: vi.fn() }),
}));

const base = { description: null, createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:00:00.000Z' };
const projects = [
  { ...base, id: 'p1', name: 'Darío’s shop', emoji: '🛍️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p2', name: 'Express QR trip', emoji: '🎟️', isFavorite: true, archivedAt: null },
  { ...base, id: 'p3', name: 'Old', emoji: null, isFavorite: false, archivedAt: '2026-10-01T00:00:00.000Z' },
];
const task = (id: string, projectId: string, title: string, extra: object = {}) => ({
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
const tasksByProject: Record<string, unknown[]> = {
  p1: [
    task('t1', 'p1', 'Enviar presupuesto', { dueDate: '2026-12-24', dueTime: '09:30' }),
    task('t2', 'p1', 'Revisar landing', { dueDate: '2026-12-24', status: 'COMPLETED' }),
    task('t3', 'p1', 'Idea sin fecha'),
  ],
  p2: [
    task('t4', 'p2', 'Generar QR', { dueDate: '2026-12-10', dueTime: '14:00', status: 'IN_PROGRESS' }),
    task('t5', 'p2', 'Viaje de enero', { dueDate: '2027-01-15' }),
  ],
  p3: [task('t6', 'p3', 'Archived project task', { dueDate: '2026-12-11' })],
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
      {config.title} / {config.subtitle}
    </output>
  );
}

const NOW = new Date(2026, 11, 26, 10, 0);

function renderCalendar(projectId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}>
      <ToolbarProvider>
        <ToolbarProbe />
        <CalendarScreen now={NOW} {...(projectId && { projectId })} />
      </ToolbarProvider>
    </QueryClientProvider>
  );
  const result = render(tree());
  /** Renders again, so a changed `navigation.search` reaches the screen. */
  return { ...result, rerender: () => result.rerender(tree()) };
}

/** The animated list item around a chip: it carries the layout identity and the motion states. */
const chipItem = (chip: HTMLElement) => chip.closest('li') as HTMLElement;

const day = (name: RegExp | string) => screen.getByRole('gridcell', { name });

describe('CalendarScreen', () => {
  beforeEach(() => {
    navigation.pathname = '/calendar';
    navigation.search = '';
    navigation.push.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the current month in a Monday-first grid with the month in the toolbar', async () => {
    stubApi();
    renderCalendar();

    const grid = await screen.findByRole('grid', { name: 'December 2026' });
    const headers = within(grid).getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    const cells = within(grid).getAllByRole('gridcell');
    expect(cells[0]).toHaveAccessibleName('Monday, November 30, 2026');
    expect(cells[0]).toHaveAttribute('data-outside', 'true');
    expect(cells[1]).toHaveAccessibleName('Tuesday, December 1, 2026');
    expect(cells.at(-1)).toHaveAccessibleName('Sunday, January 3, 2027');
    expect(day('Saturday, December 26, 2026')).toHaveAttribute('aria-current', 'date');
    expect(screen.getByTestId('toolbar')).toHaveTextContent('Calendar / December 2026');
  });

  it('places a task on its due date with its time, timed tasks first', async () => {
    stubApi();
    renderCalendar();

    const cell = await screen.findByRole('gridcell', { name: 'Thursday, December 24, 2026' });
    const chips = await within(cell).findAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['09:30Enviar presupuesto', 'Revisar landing']);
    expect(within(day('Thursday, December 10, 2026')).getByRole('button', { name: /Generar QR/ })).toHaveTextContent('14:00');
    // The project emoji shows on every chip when all projects are listed.
    expect(chips[0]?.querySelector('img')).toHaveAttribute('src', '/figma/emoji-shopping.png');
  });

  it('styles chips by status', async () => {
    stubApi();
    renderCalendar();

    expect(await screen.findByRole('button', { name: /Revisar landing/ })).toHaveAttribute('data-status', 'COMPLETED');
    expect(screen.getByRole('button', { name: /Generar QR/ })).toHaveAttribute('data-status', 'IN_PROGRESS');
    expect(screen.getByRole('button', { name: /Enviar presupuesto/ })).toHaveAttribute('data-status', 'PENDING');
  });

  it('keeps tasks without a date out of the grid and counts them', async () => {
    stubApi();
    renderCalendar();

    await screen.findByRole('button', { name: /Enviar presupuesto/ });
    expect(within(screen.getByRole('grid')).queryByText('Idea sin fecha')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'No date' })).toHaveTextContent('1 task without a date');
    // Archived projects are never shown.
    expect(screen.queryByText('Archived project task')).not.toBeInTheDocument();
  });

  it('reads the month from ?month and moves with previous, next, and today', async () => {
    navigation.search = 'month=2027-01';
    stubApi();
    const user = userEvent.setup();
    renderCalendar();

    expect(await screen.findByRole('grid', { name: 'January 2027' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Viaje de enero/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(navigation.push).toHaveBeenLastCalledWith('/calendar?month=2026-12');
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(navigation.push).toHaveBeenLastCalledWith('/calendar?month=2027-02');
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(navigation.push).toHaveBeenLastCalledWith('/calendar?month=2026-12');
  });

  it('shows only the picked project and never fetches the others', async () => {
    navigation.pathname = '/projects/p2/calendar';
    const fetchMock = stubApi();
    renderCalendar('p2');

    expect(await screen.findByRole('button', { name: /Generar QR/ })).toBeInTheDocument();
    expect(screen.queryByText('Enviar presupuesto')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain('/api/projects/p1/tasks');
    // One project: no emoji on the chips.
    expect(screen.getByRole('button', { name: /Generar QR/ }).querySelector('img')).toBeNull();
  });

  it('says so when the picked project is archived or gone', async () => {
    stubApi();
    renderCalendar('p3');

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
  });

  it('opens a task chip into a details popover', async () => {
    stubApi();
    const user = userEvent.setup();
    renderCalendar();

    await user.click(await screen.findByRole('button', { name: /Generar QR/ }));

    const details = screen.getByRole('dialog', { name: 'Generar QR' });
    expect(details).toHaveTextContent('Express QR trip');
    expect(details).toHaveTextContent('In progress');
    expect(details).toHaveTextContent('Thursday, December 10, 2026 · 14:00');
    expect(within(details).getByRole('link', { name: 'Open in Tasks' })).toHaveAttribute('href', '/projects/p2/tasks');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  describe('dragging a chip to another day', () => {
    /** The API stub, plus PATCH /api/tasks/:id answered by `patch`. */
    function stubApiWithPatch(patch: (taskId: string, body: Record<string, unknown>) => Response | Promise<Response>) {
      const list = stubApi();
      const fetchMock = vi.fn<typeof fetch>((input, init) => {
        const match = /^\/api\/tasks\/([^/]+)$/.exec(String(input));
        if (match?.[1] && init?.method === 'PATCH') return Promise.resolve(patch(match[1], JSON.parse(String(init.body))));
        return list(input, init);
      });
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    const patchCalls = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) =>
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');

    function dataTransfer() {
      const data = new Map<string, string>();
      return {
        dropEffect: 'none',
        effectAllowed: 'all',
        types: [] as string[],
        setData: (type: string, value: string) => data.set(type, value),
        getData: (type: string) => data.get(type) ?? '',
        clearData: () => data.clear(),
        setDragImage: () => undefined,
      };
    }

    function drag(chip: HTMLElement, target: HTMLElement) {
      const transfer = dataTransfer();
      fireEvent.dragStart(chip, { dataTransfer: transfer });
      fireEvent.dragEnter(target, { dataTransfer: transfer });
      fireEvent.dragOver(target, { dataTransfer: transfer });
      return {
        drop: () => {
          fireEvent.drop(target, { dataTransfer: transfer });
          fireEvent.dragEnd(chip, { dataTransfer: transfer });
        },
      };
    }

    it('moves the task to the day it is dropped on and saves only its date', async () => {
      const fetchMock = stubApiWithPatch((id, body) =>
        new Response(JSON.stringify(task(id, 'p2', 'Generar QR', { status: 'IN_PROGRESS', dueTime: '14:00', ...body })), { status: 200 }),
      );
      renderCalendar();

      const chip = await screen.findByRole('button', { name: /Generar QR/ });
      expect(chip).toHaveAttribute('draggable', 'true');
      const target = day('Wednesday, December 16, 2026');
      const dragging = drag(chip, target);
      // The cell under the pointer is highlighted while the chip is over it.
      expect(target).toHaveAttribute('data-drop-target', 'true');
      dragging.drop();

      expect(within(target).getByRole('button', { name: /Generar QR/ })).toHaveTextContent('14:00');
      expect(within(day('Thursday, December 10, 2026')).queryByRole('button', { name: /Generar QR/ })).not.toBeInTheDocument();
      expect(target).not.toHaveAttribute('data-drop-target');
      await waitFor(() => expect(patchCalls(fetchMock)).toHaveLength(1));
      const [url, init] = patchCalls(fetchMock)[0] ?? [];
      expect(String(url)).toBe('/api/tasks/t4');
      expect(JSON.parse(String(init?.body))).toEqual({ dueDate: '2026-12-16' });
    });

    it('accepts a day of the neighbouring month shown in the grid', async () => {
      const fetchMock = stubApiWithPatch((id, body) =>
        new Response(JSON.stringify(task(id, 'p2', 'Generar QR', { status: 'IN_PROGRESS', dueTime: '14:00', ...body })), { status: 200 }),
      );
      renderCalendar();

      drag(await screen.findByRole('button', { name: /Generar QR/ }), day('Saturday, January 2, 2027')).drop();

      expect(within(day('Saturday, January 2, 2027')).getByRole('button', { name: /Generar QR/ })).toBeInTheDocument();
      await waitFor(() => expect(patchCalls(fetchMock)).toHaveLength(1));
      expect(JSON.parse(String(patchCalls(fetchMock)[0]?.[1]?.body))).toEqual({ dueDate: '2027-01-02' });
    });

    it('does nothing when the chip is dropped on its own day', async () => {
      const fetchMock = stubApiWithPatch(() => new Response('{}', { status: 200 }));
      renderCalendar();

      const chip = await screen.findByRole('button', { name: /Generar QR/ });
      drag(chip, day('Thursday, December 10, 2026')).drop();

      expect(within(day('Thursday, December 10, 2026')).getByRole('button', { name: /Generar QR/ })).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(patchCalls(fetchMock)).toHaveLength(0);
    });

    it('puts the task back on its day and says so when saving fails', async () => {
      stubApiWithPatch(
        () => new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }), { status: 500 }),
      );
      renderCalendar();

      drag(await screen.findByRole('button', { name: /Generar QR/ }), day('Wednesday, December 16, 2026')).drop();

      expect(await screen.findByRole('alert')).toHaveTextContent('Could not move “Generar QR”. It is back on Thursday, December 10, 2026.');
      expect(within(day('Thursday, December 10, 2026')).getByRole('button', { name: /Generar QR/ })).toBeInTheDocument();
      expect(within(day('Wednesday, December 16, 2026')).queryByRole('button', { name: /Generar QR/ })).not.toBeInTheDocument();
    });

    it('still opens the details when a chip is clicked without dragging', async () => {
      const fetchMock = stubApiWithPatch(() => new Response('{}', { status: 200 }));
      const user = userEvent.setup();
      renderCalendar();

      await user.click(await screen.findByRole('button', { name: /Generar QR/ }));

      expect(screen.getByRole('dialog', { name: 'Generar QR' })).toBeInTheDocument();
      expect(patchCalls(fetchMock)).toHaveLength(0);
    });

    describe('animation (S8)', () => {
      const okPatch = () =>
        stubApiWithPatch((id, body) =>
          new Response(JSON.stringify(task(id, 'p2', 'Generar QR', { status: 'IN_PROGRESS', dueTime: '14:00', ...body })), { status: 200 }),
        );

      it('gives every chip a layout identity scoped to the visible month', async () => {
        stubApi();
        const view = renderCalendar();

        expect(chipItem(await screen.findByRole('button', { name: /Generar QR/ }))).toHaveAttribute('data-layout-id', '2026-12/task-t4');

        // Another month gets other identities, so chips never fly from one month to the next.
        navigation.search = 'month=2027-01';
        view.rerender();
        expect(chipItem(await screen.findByRole('button', { name: /Viaje de enero/ }))).toHaveAttribute('data-layout-id', '2027-01/task-t5');
      });

      it('dims the chip being dragged until the drag ends', async () => {
        okPatch();
        renderCalendar();

        const chip = await screen.findByRole('button', { name: /Generar QR/ });
        drag(chip, day('Wednesday, December 16, 2026'));
        await waitFor(() => expect(chipItem(chip)).toHaveAttribute('data-dragging', 'true'));
        fireEvent.dragEnd(chip);
        expect(chipItem(chip)).not.toHaveAttribute('data-dragging');
      });

      it('settles the moved chip and pulses the day it lands on, then clears both', async () => {
        okPatch();
        renderCalendar();

        const target = day('Wednesday, December 16, 2026');
        drag(await screen.findByRole('button', { name: /Generar QR/ }), target).drop();

        const moved = chipItem(within(target).getByRole('button', { name: /Generar QR/ }));
        expect(moved).toHaveAttribute('data-landing', 'true');
        expect(target).toHaveAttribute('data-landed', 'true');
        expect(day('Thursday, December 10, 2026')).not.toHaveAttribute('data-landed');
        await waitFor(() => expect(target).not.toHaveAttribute('data-landed'));
        // The GET stub is static, so the settle refetch may put the chip back: look for it anywhere.
        expect(chipItem(screen.getByRole('button', { name: /Generar QR/ }))).not.toHaveAttribute('data-landing');
      });

      it('lands the chip back on its day when saving fails', async () => {
        stubApiWithPatch(() => new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }), { status: 500 }));
        renderCalendar();

        drag(await screen.findByRole('button', { name: /Generar QR/ }), day('Wednesday, December 16, 2026')).drop();

        await screen.findByRole('alert');
        const origin = day('Thursday, December 10, 2026');
        expect(origin).toHaveAttribute('data-landed', 'true');
        expect(chipItem(within(origin).getByRole('button', { name: /Generar QR/ }))).toHaveAttribute('data-landing', 'true');
        expect(day('Wednesday, December 16, 2026')).not.toHaveAttribute('data-landed');
      });

      it('does not animate a landing when the chip is dropped on its own day', async () => {
        okPatch();
        renderCalendar();

        const origin = day('Thursday, December 10, 2026');
        drag(await screen.findByRole('button', { name: /Generar QR/ }), origin).drop();

        expect(origin).not.toHaveAttribute('data-landed');
        expect(chipItem(within(origin).getByRole('button', { name: /Generar QR/ }))).not.toHaveAttribute('data-landing');
      });
    });
  });
});
