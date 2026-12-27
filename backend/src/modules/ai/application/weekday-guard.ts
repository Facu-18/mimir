import { type AiOperation, sanitizeDate } from './ai-operations.js';

/** Weekday words, without accents, mapped to `Date#getUTCDay()` (Sunday = 0). */
const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  sunday: 0,
  lunes: 1,
  monday: 1,
  martes: 2,
  tuesday: 2,
  miercoles: 3,
  wednesday: 3,
  jueves: 4,
  thursday: 4,
  viernes: 5,
  friday: 5,
  sabado: 6,
  saturday: 6,
};

const MONTHS = new Set([
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'setiembre', 'octubre', 'noviembre', 'diciembre',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
]);

/** Phrases that push a weekday into a later week; the guard leaves those to the model. */
const LATER_WEEK = /\b(semana que viene|proxima semana|siguiente semana|next week)\b/;
/** A numeric date such as 7/1, 07-01 or 2027-01-07. */
const NUMERIC_DATE = /\d{1,4}\s*[/.-]\s*\d{1,2}/;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Lowercases and strips accents, so "Miércoles" and "miercoles" read the same. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Calendar date (`YYYY-MM-DD`) of an instant in an IANA time zone. */
export function localDate(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/**
 * Days from the reference day that the excerpt's relative terms point to, or null when it names
 * none, several different days, an explicit date, or a later week.
 */
function relativeOffset(excerpt: string, todayWeekday: number): number | null {
  const text = fold(excerpt);
  if (LATER_WEEK.test(text) || NUMERIC_DATE.test(text)) return null;
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const offsets = new Set<number>();
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const previous = words[i - 1];
    if (MONTHS.has(word)) return null;
    if (word === 'hoy' || word === 'today') offsets.add(0);
    else if (word === 'tomorrow') offsets.add(previous === 'after' ? 2 : 1);
    else if (word === 'manana') {
      // "la mañana" / "a la mañana" is the morning, not tomorrow.
      if (previous === 'pasado') offsets.add(2);
      else if (previous !== 'la') offsets.add(1);
    } else if (word in WEEKDAYS) {
      // "el jueves" is the first Thursday after today; today's own weekday means next week.
      offsets.add((WEEKDAYS[word]! - todayWeekday + 7) % 7 || 7);
    }
  }
  return offsets.size === 1 ? [...offsets][0]! : null;
}

/**
 * Small local models misread relative dates even with a calendar in the prompt. When an
 * operation's excerpt points to exactly one day ("mañana", "el jueves", "hoy", "pasado mañana"),
 * its due date is recomputed from the reference day (the note's edit date in the user's zone).
 * A date the model left empty stays empty, and everything else stays as the model sent it.
 */
export function correctRelativeDates(operations: AiOperation[], today: string): AiOperation[] {
  const todayTime = Date.parse(`${today}T00:00:00.000Z`);
  const todayWeekday = new Date(todayTime).getUTCDay();
  return operations.map((operation) => {
    if (operation.type !== 'create' && operation.type !== 'update') return operation;
    const dueDate = sanitizeDate(operation.dueDate);
    if (dueDate === null || !operation.sourceExcerpt) return operation;
    const offset = relativeOffset(operation.sourceExcerpt, todayWeekday);
    if (offset === null) return operation;
    const corrected = new Date(todayTime + offset * DAY_MS).toISOString().slice(0, 10);
    return corrected === dueDate ? operation : { ...operation, dueDate: corrected };
  });
}
