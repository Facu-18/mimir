import type { Task } from '@/lib/api/types';

/**
 * Month-grid arithmetic for the calendar. Task dates are "YYYY-MM-DD" calendar days, so every
 * step here is UTC date math on plain year/month/day numbers: local time zones never shift a day.
 */

/** A calendar month; `month` is 1–12. */
export interface YearMonth {
  year: number;
  month: number;
}

export interface GridDay {
  /** "YYYY-MM-DD". */
  date: string;
  day: number;
  /** False for the leading and trailing days of the neighbouring months. */
  inMonth: boolean;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Day-of-week headers; weeks start on Monday. */
export const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const pad = (value: number) => String(value).padStart(2, '0');
const isoOf = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

function parseIso(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** The weeks (Monday to Sunday) that cover the month, padded with the neighbouring months' days. */
export function buildMonthGrid({ year, month }: YearMonth): GridDay[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const weekCount = Math.ceil((leading + daysInMonth) / 7);

  const weeks: GridDay[][] = [];
  for (let week = 0; week < weekCount; week += 1) {
    const days: GridDay[] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const date = new Date(Date.UTC(year, month - 1, 1 - leading + week * 7 + weekday));
      days.push({ date: isoOf(date), day: date.getUTCDate(), inMonth: date.getUTCMonth() === month - 1 });
    }
    weeks.push(days);
  }
  return weeks;
}

/** Reads `?month=YYYY-MM`; anything else falls back to the given month. */
export function parseMonthParam(value: string | null, fallback: YearMonth): YearMonth {
  const match = value ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (!match) return fallback;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : fallback;
}

export function formatMonthParam({ year, month }: YearMonth): string {
  return `${year}-${pad(month)}`;
}

export function addMonths({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** "December 2026". */
export function monthLabel({ year, month }: YearMonth): string {
  return `${MONTHS[month - 1]} ${year}`;
}

/** "Thursday, December 24, 2026". */
export function fullDateLabel(date: string): string {
  const day = parseIso(date);
  return `${WEEKDAYS[day.getUTCDay()]}, ${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}, ${day.getUTCFullYear()}`;
}

/** Today's "YYYY-MM-DD" on the person's own clock. */
export function localToday(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function yearMonthOf(date: string): YearMonth {
  const [year = 1970, month = 1] = date.split('-').map(Number);
  return { year, month };
}

/** A copy of the list with one task moved to another "YYYY-MM-DD" day; its time is kept. */
export function setTaskDueDate<T extends Pick<Task, 'id' | 'dueDate'>>(tasks: readonly T[], taskId: string, dueDate: string | null): T[] {
  return tasks.map((task) => (task.id === taskId ? { ...task, dueDate } : task));
}

/** Dated tasks by day; each day lists timed tasks by time, then untimed ones, then by title. */
export function tasksByDate<T extends Pick<Task, 'dueDate' | 'dueTime' | 'title'>>(tasks: readonly T[]): Map<string, T[]> {
  const byDate = new Map<string, T[]>();
  for (const task of tasks) {
    if (!task.dueDate) continue;
    const list = byDate.get(task.dueDate);
    if (list) list.push(task);
    else byDate.set(task.dueDate, [task]);
  }
  for (const list of byDate.values()) {
    list.sort((a, b) => {
      if (a.dueTime !== b.dueTime) {
        if (a.dueTime === null) return 1;
        if (b.dueTime === null) return -1;
        return a.dueTime.localeCompare(b.dueTime);
      }
      return a.title.localeCompare(b.title);
    });
  }
  return byDate;
}
