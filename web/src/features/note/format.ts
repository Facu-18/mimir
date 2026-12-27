const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "10:42" */
export function formatTime(iso: string): string {
  return time.format(new Date(iso));
}

/** "Thursday, Nov 19" */
export function formatLongDay(iso: string): string {
  return longDay.format(new Date(iso));
}

/** The toolbar subtitle: "Edited today at 10:42", "Edited yesterday at 10:42", "Edited Nov 19 at 10:42". */
export function formatEdited(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const day = sameDay(date, now) ? 'today' : sameDay(date, yesterday) ? 'yesterday' : shortDay.format(date);
  return `Edited ${day} at ${time.format(date)}`;
}

/** A model id as people say it: "claude-haiku-5-5" is "Claude Haiku"; unknown ids stay as they are. */
export function modelDisplayName(model: string): string {
  if (model.startsWith('claude-haiku-')) return 'Claude Haiku';
  return model;
}

/** The note header meta: "3 tasks", "3 tasks · 1 idea", "0 tasks · 2 ideas" (no ideas part at 0). */
export function formatNoteMeta(taskCount: number, ideaCount: number): string {
  const tasks = taskCount === 1 ? '1 task' : `${taskCount} tasks`;
  if (ideaCount === 0) return tasks;
  return `${tasks} · ${ideaCount === 1 ? '1 idea' : `${ideaCount} ideas`}`;
}
