import type { Task } from '@/lib/api/types';
import { dayNumber, weekdayLabel } from './task-groups';

/**
 * Relative date phrases the AI resolves (README §12: "mañana", "jueves"), Spanish and English.
 * Longer phrases come first, so "pasado mañana" wins over "mañana" at the same position.
 */
const RELATIVE_PHRASES = [
  'pasado mañana',
  'la semana que viene',
  'la próxima semana',
  'el próximo mes',
  'el mes que viene',
  'fin de semana',
  'esta noche',
  'esta tarde',
  'mañana',
  'hoy',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
  'day after tomorrow',
  'next week',
  'next month',
  'this weekend',
  'tonight',
  'tomorrow',
  'today',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const RELATIVE_PATTERN = new RegExp(`(?<!\\p{L})(?:${RELATIVE_PHRASES.join('|')})(?!\\p{L})`, 'iu');

/**
 * The relative date phrase in a note excerpt, verbatim as the note wrote it ("Mañana"), or null
 * when there is none. The API does not store the phrase separately, so the inspector shows the
 * "“Mañana” → Fri, Nov 20" line only when the excerpt itself proves it.
 */
export function relativePhrase(excerpt: string): string | null {
  return RELATIVE_PATTERN.exec(excerpt)?.[0] ?? null;
}

/** A calendar day as "Fri, Nov 20"; null when the value is not a date. */
export function formatDay(dueDate: string): string | null {
  const day = dayNumber(dueDate);
  return day === null ? null : weekdayLabel(day);
}

const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** An instant in the user's local time, as the activity shows it: "Nov 19, 10:42". */
export function formatStamp(iso: string): string {
  const parts = Object.fromEntries(stamp.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.month} ${parts.day}, ${parts.hour}:${parts.minute}`;
}

export interface ActivityEntry {
  id: 'created' | 'edited';
  actor: 'mimir' | 'you';
  text: string;
  at: string;
}

/**
 * The activity the API can prove: who created the task (`source` + `createdAt`) and when you
 * last edited it (`manuallyEditedAt`). There is no activity log, so nothing else is shown.
 */
export function activityOf(task: Task, sourceNoteTitle: string | null): ActivityEntry[] {
  const created: ActivityEntry =
    task.source === 'AI'
      ? {
          id: 'created',
          actor: 'mimir',
          text: sourceNoteTitle ? `Created by Mimir from “${sourceNoteTitle}”` : 'Created by Mimir',
          at: formatStamp(task.createdAt),
        }
      : { id: 'created', actor: 'you', text: 'Created by you', at: formatStamp(task.createdAt) };

  return task.manuallyEditedAt
    ? [created, { id: 'edited', actor: 'you', text: 'Edited by you', at: formatStamp(task.manuallyEditedAt) }]
    : [created];
}
