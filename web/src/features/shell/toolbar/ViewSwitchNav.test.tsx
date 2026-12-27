import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewSwitchNav } from './ViewSwitchNav';

const navigation = vi.hoisted(() => ({ pathname: '/projects/p1/note', push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, replace: vi.fn(), prefetch: vi.fn() }),
}));

describe('ViewSwitchNav', () => {
  beforeEach(() => {
    navigation.pathname = '/projects/p1/note';
    navigation.push.mockReset();
  });

  it('marks the view of the current route', () => {
    render(<ViewSwitchNav projectId="p1" />);

    expect(screen.getByRole('radio', { name: 'Note' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Board' })).toHaveAttribute('aria-checked', 'false');
  });

  it('keeps the project of the route when another view is clicked', async () => {
    render(<ViewSwitchNav projectId="p1" />);

    await userEvent.click(screen.getByRole('radio', { name: 'Board' }));
    expect(navigation.push).toHaveBeenCalledWith('/projects/p1/board');

    await userEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(navigation.push).toHaveBeenCalledWith('/projects/p1/tasks');
  });

  it('stays on all projects when switching from the all-projects board', async () => {
    navigation.pathname = '/board';
    render(<ViewSwitchNav projectId="p1" />);

    await userEvent.click(screen.getByRole('radio', { name: 'List' }));

    expect(navigation.push).toHaveBeenCalledWith('/tasks');
  });

  it('marks the board view on a project board', () => {
    navigation.pathname = '/projects/p1/board';
    render(<ViewSwitchNav projectId="p1" />);

    expect(screen.getByRole('radio', { name: 'Board' })).toHaveAttribute('aria-checked', 'true');
  });

  it('opens the current project note from another view', async () => {
    navigation.pathname = '/board';
    render(<ViewSwitchNav projectId="p1" />);

    await userEvent.click(screen.getByRole('radio', { name: 'Note' }));

    expect(navigation.push).toHaveBeenCalledWith('/projects/p1/note');
  });

  it('does not navigate when the selected view is clicked again', async () => {
    render(<ViewSwitchNav projectId="p1" />);

    await userEvent.click(screen.getByRole('radio', { name: 'Note' }));

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('offers four views, Calendar last, and keeps the project when opening it', async () => {
    render(<ViewSwitchNav projectId="p1" />);
    navigation.pathname = '/projects/p1/board';

    expect(screen.getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Note', 'Board', 'List', 'Calendar']);
    await userEvent.click(screen.getByRole('radio', { name: 'Calendar' }));
    expect(navigation.push).toHaveBeenCalledWith('/projects/p1/calendar');
  });

  it('marks the calendar view and stays on all projects from it', async () => {
    navigation.pathname = '/calendar';
    render(<ViewSwitchNav projectId="p1" />);

    expect(screen.getByRole('radio', { name: 'Calendar' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'Board' }));
    expect(navigation.push).toHaveBeenCalledWith('/board');
  });

  it('disables the Note view when there is no project', () => {
    navigation.pathname = '/board';
    render(<ViewSwitchNav projectId={undefined} />);

    expect(screen.getByRole('radio', { name: 'Note' })).toBeDisabled();
  });
});
