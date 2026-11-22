import type { Task } from '@/lib/api/types';

/**
 * Screen 04 (`53:683`) groups tasks by due date relative to the user's local calendar day.
 * Dates are calendar days (`YYYY-MM-DD`): they are compared as day numbers, never as instants,
 * so no time zone can shift a task into another group.
 */

export type GroupId = 'earlier' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export interface TaskGroup {
  id: GroupId;
  title: string;
  /** The Figma emoji image of the header; null where the design has none. */
  emoji: string | null;
  /** The small caption after the title ("Thu, Nov 19", "Nov 23 – 27", …). */
  subtitle: string | null;
  tasks: Task[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAY_MS = 86_400_000;

/** A calendar day as a whole number of days (UTC midnight / day), so arithmetic ignores DST. */
type DayNumber = number;

/** "YYYY-MM-DD" to a day number; null when it is not a real date. */
export function dayNumber(value: string): DayNumber | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date.getTime() / DAY_MS;
}

/** The user's local calendar day of `now`. */
export function localDayNumber(now: Date): DayNumber {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
}

const dateOf = (day: DayNumber) => new Date(day * DAY_MS);
const monthDay = (day: DayNumber) => `${MONTHS[dateOf(day).getUTCMonth()]} ${dateOf(day).getUTCDate()}`;

/** "Thu, Nov 19". */
export function weekdayLabel(day: DayNumber): string {
  return `${WEEKDAYS[dateOf(day).getUTCDay()]}, ${monthDay(day)}`;
}

/** "Nov 23 – 27", "Oct 30 – Nov 1", or "Nov 1" for a single day. */
function rangeLabel(from: DayNumber, to: DayNumber): string {
  if (from === to) return monthDay(from);
  const sameMonth = dateOf(from).getUTCMonth() === dateOf(to).getUTCMonth();
  return `${monthDay(from)} – ${sameMonth ? dateOf(to).getUTCDate() : monthDay(to)}`;
}

/** Sunday of the Monday-to-Sunday week that holds `day`. */
function weekEnd(day: DayNumber): DayNumber {
  const sinceMonday = (dateOf(day).getUTCDay() + 6) % 7;
  return day - sinceMonday + 6;
}

/** Date, then time (untimed last), then creation order. */
function compareTasks(a: Task, b: Task): number {
  if (a.dueDate !== b.dueDate) return (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
  if (a.dueTime !== b.dueTime) {
    if (a.dueTime === null) return 1;
    if (b.dueTime === null) return -1;
    return a.dueTime.localeCompare(b.dueTime);
  }
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Groups tasks as the design does: Today, Tomorrow, This week (the rest of the current
 * Monday-to-Sunday week after tomorrow), Later, and No date. Past dates go to "Earlier" at the
 * top, so an overdue task is never hidden. Empty groups are left out.
 */
export function groupTasks(tasks: readonly Task[], now: Date = new Date()): TaskGroup[] {
  const today = localDayNumber(now);
  const tomorrow = today + 1;
  const sunday = weekEnd(today);
  const weekFrom = tomorrow + 1;

  const groups: TaskGroup[] = [
    { id: 'earlier', title: 'Earlier', emoji: null, subtitle: null, tasks: [] },
    { id: 'today', title: 'Today', emoji: '☀️', subtitle: weekdayLabel(today), tasks: [] },
    { id: 'tomorrow', title: 'Tomorrow', emoji: '🗓️', subtitle: weekdayLabel(tomorrow), tasks: [] },
    { id: 'week', title: 'This week', emoji: '📅', subtitle: weekFrom <= sunday ? rangeLabel(weekFrom, sunday) : null, tasks: [] },
    { id: 'later', title: 'Later', emoji: null, subtitle: null, tasks: [] },
    { id: 'none', title: 'No date', emoji: '📭', subtitle: 'Mimir never invents a date', tasks: [] },
  ];
  const byId = new Map(groups.map((group) => [group.id, group]));

  for (const task of [...tasks].sort(compareTasks)) {
    byId.get(groupOf(task, today, sunday))?.tasks.push(task);
  }
  return groups.filter((group) => group.tasks.length > 0);
}

function groupOf(task: Task, today: DayNumber, sunday: DayNumber): GroupId {
  const day = task.dueDate ? dayNumber(task.dueDate) : null;
  if (day === null) return 'none';
  if (day < today) return 'earlier';
  if (day === today) return 'today';
  if (day === today + 1) return 'tomorrow';
  return day <= sunday ? 'week' : 'later';
}

export interface VisibilityOptions {
  showCompleted: boolean;
  /** Completed tasks that stay visible for a moment, so their check-off can play. */
  keep?: ReadonlySet<string>;
}

/** Completed tasks are hidden unless asked for. */
export function visibleTasks(tasks: readonly Task[], { showCompleted, keep }: VisibilityOptions): Task[] {
  return tasks.filter((task) => showCompleted || task.status !== 'COMPLETED' || keep?.has(task.id));
}
