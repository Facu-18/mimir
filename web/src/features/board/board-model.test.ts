import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/api/types';
import { boardSubtitle, groupByStatus, projectInitial, resolveDrop, setTaskStatus } from './board-model';
import { formatDueLabel } from './due-label';

const task = (id: string, status: Task['status']): Task => ({
  id,
  projectId: 'p1',
  title: id,
  description: null,
  dueDate: null,
  dueTime: null,
  status,
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
});

describe('groupByStatus', () => {
  it('puts each task in its status column, keeping API order, and counts them', () => {
    const groups = groupByStatus([
      task('a', 'PENDING'),
      task('b', 'COMPLETED'),
      task('c', 'PENDING'),
      task('d', 'IN_PROGRESS'),
    ]);
    expect(groups.PENDING.map((t) => t.id)).toEqual(['a', 'c']);
    expect(groups.IN_PROGRESS.map((t) => t.id)).toEqual(['d']);
    expect(groups.COMPLETED.map((t) => t.id)).toEqual(['b']);
  });

  it('returns three empty columns for no tasks', () => {
    expect(groupByStatus([])).toEqual({ PENDING: [], IN_PROGRESS: [], COMPLETED: [] });
  });
});

describe('setTaskStatus', () => {
  it('changes only the matching task', () => {
    const list = [task('a', 'PENDING'), task('b', 'PENDING')];
    const next = setTaskStatus(list, 'b', 'COMPLETED');
    expect(next.map((t) => t.status)).toEqual(['PENDING', 'COMPLETED']);
    expect(next[0]).toBe(list[0]);
    expect(list[1]?.status).toBe('PENDING');
  });

  it('returns the same list when nothing changes', () => {
    const list = [task('a', 'PENDING')];
    expect(setTaskStatus(list, 'a', 'PENDING')).toBe(list);
    expect(setTaskStatus(list, 'missing', 'COMPLETED')).toBe(list);
  });
});

describe('resolveDrop', () => {
  it('returns the column the task was dropped on', () => {
    expect(resolveDrop({ status: 'PENDING' }, 'IN_PROGRESS')).toBe('IN_PROGRESS');
  });

  it('ignores a drop on the same column or outside every column', () => {
    expect(resolveDrop({ status: 'PENDING' }, 'PENDING')).toBeNull();
    expect(resolveDrop({ status: 'PENDING' }, undefined)).toBeNull();
    expect(resolveDrop({ status: 'PENDING' }, 'some-card-id')).toBeNull();
  });
});

describe('labels', () => {
  it('takes the first letter of the project name for the chip', () => {
    expect(projectInitial('Darío’s shop')).toBe('D');
    expect(projectInitial('  express QR trip')).toBe('E');
    expect(projectInitial('')).toBe('?');
  });

  it('writes the toolbar subtitle with a singular and plural count', () => {
    expect(boardSubtitle(undefined)).toBe('All projects');
    expect(boardSubtitle(1)).toBe('All projects · 1 task');
    expect(boardSubtitle(8)).toBe('All projects · 8 tasks');
    // With a project picked the selector names it, so the subtitle only counts.
    expect(boardSubtitle(undefined, true)).toBeUndefined();
    expect(boardSubtitle(1, true)).toBe('1 task');
    expect(boardSubtitle(4, true)).toBe('4 tasks');
  });
});

describe('formatDueLabel', () => {
  // Sunday, November 22, 2026, mid-afternoon local time.
  const now = new Date(2026, 10, 22, 15, 30);

  it('shows nothing when the task has no date', () => {
    expect(formatDueLabel(null, now)).toBeNull();
    expect(formatDueLabel('2026-02-30', now)).toBeNull();
    expect(formatDueLabel('soon', now)).toBeNull();
  });

  it('names today, tomorrow, and yesterday', () => {
    expect(formatDueLabel('2026-11-22', now)).toBe('Today');
    expect(formatDueLabel('2026-11-23', now)).toBe('Tomorrow');
    expect(formatDueLabel('2026-11-21', now)).toBe('Yesterday');
  });

  it('shows the weekday and date for the next six days', () => {
    expect(formatDueLabel('2026-11-26', now)).toBe('Thu, Nov 26');
    expect(formatDueLabel('2026-11-27', now)).toBe('Fri, Nov 27');
    expect(formatDueLabel('2026-11-28', now)).toBe('Sat, Nov 28');
  });

  it('says "Next week" only for a later day inside next Monday-to-Sunday week', () => {
    expect(formatDueLabel('2026-11-29', now)).toBe('Next week');
    // From Monday the 23rd, next week is Nov 30 to Dec 6.
    const monday = new Date(2026, 10, 23, 9, 0);
    expect(formatDueLabel('2026-11-30', monday)).toBe('Next week');
    expect(formatDueLabel('2026-12-06', monday)).toBe('Next week');
    expect(formatDueLabel('2026-12-07', monday)).toBe('Dec 7');
  });

  it('shows the month and day otherwise, with the year outside this year', () => {
    expect(formatDueLabel('2026-11-17', now)).toBe('Nov 17');
    expect(formatDueLabel('2026-12-25', now)).toBe('Dec 25');
    expect(formatDueLabel('2027-01-04', now)).toBe('Jan 4, 2027');
  });
});
