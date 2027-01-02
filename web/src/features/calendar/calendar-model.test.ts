import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/api/types';
import { addMonths, buildMonthGrid, formatMonthParam, fullDateLabel, localToday, monthLabel, parseMonthParam, setTaskDueDate, tasksByDate } from './calendar-model';

const task = (id: string, dueDate: string | null, dueTime: string | null, title = id) =>
  ({ id, title, dueDate, dueTime }) as Pick<Task, 'id' | 'title' | 'dueDate' | 'dueTime'> as Task;

describe('calendar model', () => {
  it('builds a Monday-first grid that covers the whole month', () => {
    const weeks = buildMonthGrid({ year: 2026, month: 12 });
    // 2026-12-01 is a Tuesday, so the grid starts on Monday 2026-11-30.
    expect(weeks[0]?.[0]).toEqual({ date: '2026-11-30', day: 30, inMonth: false });
    expect(weeks[0]?.[1]).toEqual({ date: '2026-12-01', day: 1, inMonth: true });
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    const days = weeks.flat();
    expect(days.filter((day) => day.inMonth).map((day) => day.day)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    // 2026-12-31 is a Thursday; the last week runs to Sunday 2027-01-03.
    expect(days.at(-1)).toEqual({ date: '2027-01-03', day: 3, inMonth: false });
  });

  it('handles a leap February and a month that starts on Monday', () => {
    const feb = buildMonthGrid({ year: 2028, month: 2 }).flat().filter((day) => day.inMonth);
    expect(feb).toHaveLength(29);
    // 2027-02-01 is a Monday: no leading days.
    expect(buildMonthGrid({ year: 2027, month: 2 })[0]?.[0]).toEqual({ date: '2027-02-01', day: 1, inMonth: true });
  });

  it('parses and formats the month search param, falling back on bad input', () => {
    const fallback = { year: 2026, month: 12 };
    expect(parseMonthParam('2027-03', fallback)).toEqual({ year: 2027, month: 3 });
    expect(parseMonthParam(null, fallback)).toEqual(fallback);
    expect(parseMonthParam('2027-13', fallback)).toEqual(fallback);
    expect(parseMonthParam('nope', fallback)).toEqual(fallback);
    expect(formatMonthParam({ year: 2027, month: 3 })).toBe('2027-03');
  });

  it('steps months across years and labels them', () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(monthLabel({ year: 2026, month: 12 })).toBe('December 2026');
    expect(fullDateLabel('2026-12-24')).toBe('Thursday, December 24, 2026');
  });

  it('reads today from the local clock', () => {
    expect(localToday(new Date(2026, 11, 26, 23, 30))).toBe('2026-12-26');
  });

  it('groups dated tasks by day, timed first by time, untimed last', () => {
    const map = tasksByDate([
      task('late', '2026-12-24', '18:00'),
      task('none', '2026-12-24', null),
      task('early', '2026-12-24', '09:15'),
      task('undated', null, null),
    ]);
    expect(map.get('2026-12-24')?.map((t) => t.id)).toEqual(['early', 'late', 'none']);
    expect([...map.keys()]).toEqual(['2026-12-24']);
  });

  it('moves one task to another day and keeps its time and the other tasks', () => {
    const list = [task('a', '2026-12-24', '09:30'), task('b', '2026-12-24', null)];
    const moved = setTaskDueDate(list, 'a', '2027-01-02');
    expect(moved.map((t) => [t.id, t.dueDate, t.dueTime])).toEqual([
      ['a', '2027-01-02', '09:30'],
      ['b', '2026-12-24', null],
    ]);
    expect(list[0]?.dueDate).toBe('2026-12-24');
  });
});
