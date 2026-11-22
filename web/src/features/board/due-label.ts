const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAY_MS = 86_400_000;

/** Parses the API's "YYYY-MM-DD" as a calendar day; null when it is not a real date. */
function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCMonth() === month && date.getUTCDate() === day ? date : null;
}

/** The local calendar day of `now`, as a UTC midnight, so day differences ignore DST. */
function localDay(now: Date): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** Monday of the week that holds `day` (weeks start on Monday). */
function weekStart(day: Date): number {
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return day.getTime() - sinceMonday * DAY_MS;
}

/**
 * The BoardCard date (`52:478`), relative to the user's local day:
 * "Today", "Tomorrow", "Yesterday"; "Thu, Nov 26" for the next six days; "Next week" for a
 * later day that falls in next Monday-to-Sunday week; otherwise "Nov 17" (with the year when it
 * is not this year). Null when there is no date, so nothing is invented.
 */
export function formatDueLabel(dueDate: string | null, now: Date = new Date()): string | null {
  if (!dueDate) return null;
  const due = parseDay(dueDate);
  if (!due) return null;

  const today = localDay(now);
  const days = Math.round((due.getTime() - today.getTime()) / DAY_MS);
  const month = MONTHS[due.getUTCMonth()];
  const dayOfMonth = due.getUTCDate();

  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days > 1 && days < 7) return `${WEEKDAYS[due.getUTCDay()]}, ${month} ${dayOfMonth}`;
  if (days >= 7 && weekStart(due) - weekStart(today) === 7 * DAY_MS) return 'Next week';
  if (due.getUTCFullYear() === today.getUTCFullYear()) return `${month} ${dayOfMonth}`;
  return `${month} ${dayOfMonth}, ${due.getUTCFullYear()}`;
}
