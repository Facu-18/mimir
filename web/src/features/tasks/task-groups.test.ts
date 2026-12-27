import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/api/types';
import { groupTasks, visibleTasks } from './task-groups';

const task = (id: string, dueDate: string | null, extra: Partial<Task> = {}): Task => ({
  id,
  projectId: 'p1',
  title: id,
  description: null,
  dueDate,
  dueTime: null,
  status: 'PENDING',
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...extra,
});

/** A local time, as the user's clock reads it. */
const at = (year: number, month: number, day: number, hour = 9) => new Date(year, month - 1, day, hour);

const summary = (tasks: Task[], now: Date) =>
  groupTasks(tasks, now).map((group) => [group.id, group.subtitle, group.tasks.map((t) => t.id)]);

describe('groupTasks', () => {
  // Thursday, Nov 19 2026: tomorrow is Friday, and this week is Saturday and Sunday.
  const thursday = at(2026, 11, 19);

  it('splits tasks into Today, Tomorrow, This week, Later, and No date', () => {
    const tasks = [
      task('none', null),
      task('later', '2026-11-23'),
      task('sun', '2026-11-22'),
      task('sat', '2026-11-21'),
      task('fri', '2026-11-20'),
      task('thu', '2026-11-19'),
    ];
    expect(summary(tasks, thursday)).toEqual([
      ['today', 'Thu, Nov 19', ['thu']],
      ['tomorrow', 'Fri, Nov 20', ['fri']],
      ['week', 'Nov 21 – 22', ['sat', 'sun']],
      ['later', null, ['later']],
      ['none', 'Mimir never invents a date', ['none']],
    ]);
  });

  it('uses the group titles and emoji of the design', () => {
    const groups = groupTasks([task('a', '2026-11-19'), task('b', '2026-11-20'), task('c', '2026-11-21'), task('d', null)], thursday);
    expect(groups.map((g) => [g.title, g.emoji])).toEqual([
      ['Today', '☀️'],
      ['Tomorrow', '🗓️'],
      ['This week', '📅'],
      ['No date', '📭'],
    ]);
  });

  it('leaves out empty groups', () => {
    expect(summary([task('none', null)], thursday)).toEqual([['none', 'Mimir never invents a date', ['none']]]);
  });

  it('has no This week on a Saturday, because tomorrow is the last day of the week', () => {
    const saturday = at(2026, 11, 21);
    expect(summary([task('sun', '2026-11-22'), task('mon', '2026-11-23')], saturday)).toEqual([
      ['tomorrow', 'Sun, Nov 22', ['sun']],
      ['later', null, ['mon']],
    ]);
  });

  it('puts next week in Later on a Sunday (weeks run Monday to Sunday)', () => {
    const sunday = at(2026, 11, 22, 23);
    expect(summary([task('mon', '2026-11-23'), task('tue', '2026-11-24')], sunday)).toEqual([
      ['tomorrow', 'Mon, Nov 23', ['mon']],
      ['later', null, ['tue']],
    ]);
  });

  it('spans the rest of the week from Wednesday on a Monday, across a month edge', () => {
    const monday = at(2026, 11, 30);
    const groups = groupTasks([task('wed', '2026-12-02'), task('sun', '2026-12-06'), task('mon', '2026-12-07')], monday);
    expect(groups.map((g) => [g.id, g.subtitle, g.tasks.map((t) => t.id)])).toEqual([
      ['week', 'Dec 2 – 6', ['wed', 'sun']],
      ['later', null, ['mon']],
    ]);
  });

  it('writes the range across two months in full', () => {
    const friday = at(2026, 10, 30);
    expect(groupTasks([task('sun', '2026-11-01')], friday)[0]?.subtitle).toBe('Nov 1');
    const wednesday = at(2026, 10, 28);
    expect(groupTasks([task('sat', '2026-10-31')], wednesday)[0]?.subtitle).toBe('Oct 30 – Nov 1');
  });

  it('keeps past dates in an Earlier group instead of hiding them', () => {
    expect(summary([task('old', '2026-11-10')], thursday)).toEqual([['earlier', null, ['old']]]);
  });

  it('reads the date as a calendar day, whatever the clock time (no UTC shift)', () => {
    const lateNight = at(2026, 11, 19, 23);
    const earlyMorning = at(2026, 11, 19, 0);
    expect(summary([task('thu', '2026-11-19')], lateNight)[0]?.[0]).toBe('today');
    expect(summary([task('thu', '2026-11-19')], earlyMorning)[0]?.[0]).toBe('today');
  });

  it('orders a group by date, then time (untimed last), then creation', () => {
    const tasks = [
      task('untimed', '2026-11-19', { createdAt: '2026-11-01T08:00:00.000Z' }),
      task('late', '2026-11-19', { dueTime: '18:00' }),
      task('early', '2026-11-19', { dueTime: '09:30' }),
      task('untimed-older', '2026-11-19', { createdAt: '2026-10-01T08:00:00.000Z' }),
    ];
    expect(groupTasks(tasks, thursday)[0]?.tasks.map((t) => t.id)).toEqual(['early', 'late', 'untimed-older', 'untimed']);
  });
});

describe('visibleTasks', () => {
  const tasks = [task('open', null), task('done', null, { status: 'COMPLETED' }), task('going', null, { status: 'IN_PROGRESS' })];

  it('hides completed tasks by default', () => {
    expect(visibleTasks(tasks, { showCompleted: false }).map((t) => t.id)).toEqual(['open', 'going']);
  });

  it('shows completed tasks when asked', () => {
    expect(visibleTasks(tasks, { showCompleted: true }).map((t) => t.id)).toEqual(['open', 'done', 'going']);
  });

  it('keeps a just-completed task visible while it checks off', () => {
    expect(visibleTasks(tasks, { showCompleted: false, keep: new Set(['done']) }).map((t) => t.id)).toEqual([
      'open',
      'done',
      'going',
    ]);
  });
});
