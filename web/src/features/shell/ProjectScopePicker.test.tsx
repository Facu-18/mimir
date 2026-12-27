import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectScopePicker } from './ProjectScopePicker';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ ...router, replace: vi.fn(), prefetch: vi.fn() }),
}));

const base = { description: null, isFavorite: false, createdAt: '2026-11-19T10:00:00.000Z', updatedAt: '2026-11-19T10:00:00.000Z' };
const projects = [
  { ...base, id: 'p1', name: 'Personal notes', emoji: '📝', archivedAt: null },
  { ...base, id: 'p2', name: 'Express QR trip', emoji: null, archivedAt: null },
  { ...base, id: 'p3', name: 'Archived', emoji: null, archivedAt: '2026-10-02T00:00:00.000Z' },
];

function renderPicker(props: Parameters<typeof ProjectScopePicker>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ProjectScopePicker {...props} />
    </QueryClientProvider>,
  );
}

describe('ProjectScopePicker', () => {
  beforeEach(() => {
    router.push.mockReset();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: projects })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the project you are in, and lists all projects plus the active ones', async () => {
    const user = userEvent.setup();
    renderPicker({ projectId: 'p2', view: 'board' });
    const button = screen.getByRole('button', { name: 'Project' });
    expect(await screen.findByText('Express QR trip')).toBeInTheDocument();

    await user.click(button);

    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent?.replace('✓', ''))).toEqual(['All projects', '📝 Personal notes', 'Express QR trip']);
    expect(screen.getByRole('menuitemradio', { name: /Express QR trip/ })).toHaveAttribute('aria-checked', 'true');
  });

  it("opens the picked project's board, and all projects from the first item", async () => {
    const user = userEvent.setup();
    renderPicker({ projectId: 'p2', view: 'board' });
    await screen.findByText('Express QR trip');

    await user.click(screen.getByRole('button', { name: 'Project' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Personal notes/ }));
    expect(router.push).toHaveBeenCalledWith('/projects/p1/board');

    await user.click(screen.getByRole('button', { name: 'Project' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'All projects' }));
    expect(router.push).toHaveBeenCalledWith('/board');
  });

  it('keeps the list view when switching projects', async () => {
    const user = userEvent.setup();
    renderPicker({ projectId: undefined, view: 'list' });
    expect(await screen.findByText('All projects')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Project' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Express QR trip/ }));

    expect(router.push).toHaveBeenCalledWith('/projects/p2/tasks');
  });

  it('keeps the calendar view when switching projects, and back to all projects', async () => {
    const user = userEvent.setup();
    renderPicker({ projectId: 'p1', view: 'calendar' });
    await screen.findByText('📝 Personal notes');

    await user.click(screen.getByRole('button', { name: 'Project' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Express QR trip/ }));
    expect(router.push).toHaveBeenCalledWith('/projects/p2/calendar');

    await user.click(screen.getByRole('button', { name: 'Project' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'All projects' }));
    expect(router.push).toHaveBeenCalledWith('/calendar');
  });
});
