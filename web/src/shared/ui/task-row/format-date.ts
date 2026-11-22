const DAY_MS = 24 * 60 * 60 * 1000;

const sameYear = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const otherYear = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

/** Parses the API's "YYYY-MM-DD" as a local calendar day (not UTC midnight). */
function parseDay(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * A task's due date as the design writes it: "Today", "Tomorrow", "Yesterday", or "Thu, Nov 26"
 * (with the year only when it is not the current one), plus ", HH:mm" when the task has a time.
 * Returns null when the task has no date; a missing date is never invented.
 */
export function formatTaskDate(dueDate: string | null, dueTime: string | null, today: Date = new Date()): string | null {
  if (!dueDate) return null;
  const day = parseDay(dueDate);
  const offset = Math.round((day.getTime() - startOfDay(today).getTime()) / DAY_MS);

  let label: string;
  if (offset === 0) label = 'Today';
  else if (offset === 1) label = 'Tomorrow';
  else if (offset === -1) label = 'Yesterday';
  else label = (day.getFullYear() === today.getFullYear() ? sameYear : otherYear).format(day);

  return dueTime ? `${label}, ${dueTime}` : label;
}
