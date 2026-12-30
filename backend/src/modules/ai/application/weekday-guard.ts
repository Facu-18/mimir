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
 * What a text says about the day: 'none' when it names no day at all, the offset from the
 * reference day when it points to exactly one, or 'other' for an explicit date, a month, a
 * later week, or several different days.
 */
function dayTerms(excerpt: string, todayWeekday: number): number | 'none' | 'other' {
  const text = fold(excerpt);
  if (LATER_WEEK.test(text) || NUMERIC_DATE.test(text)) return 'other';
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const offsets = new Set<number>();
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const previous = words[i - 1];
    if (MONTHS.has(word)) return 'other';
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
  if (offsets.size === 0) return 'none';
  return offsets.size === 1 ? [...offsets][0]! : 'other';
}

/** Where the operations come from, so the guard reads the right text for the day. */
export interface DateGuardContext {
  /** The note as the model saw it. An excerpt the note no longer holds is stale and never read. */
  noteContent?: string;
  /** A contextual instruction: the day it names wins over the selected text, which it may correct. */
  instruction?: string;
  /** The corrected selection, read instead of the selected text when the instruction names no day. */
  rewrite?: string | null;
}

/**
 * Small local models misread relative dates even with a calendar in the prompt. When an
 * operation's excerpt points to exactly one day ("mañana", "el jueves", "hoy", "pasado mañana"),
 * its due date is recomputed from the reference day (the note's edit date in the user's zone).
 * A date the model left empty stays empty, and everything else stays as the model sent it.
 */
export function correctRelativeDates(operations: AiOperation[], today: string, context: DateGuardContext = {}): AiOperation[] {
  const todayTime = Date.parse(`${today}T00:00:00.000Z`);
  const todayWeekday = new Date(todayTime).getUTCDay();
  const note = context.noteContent === undefined ? undefined : fold(context.noteContent);
  const asked = context.instruction === undefined ? 'none' : dayTerms(context.instruction, todayWeekday);
  const offsetFor = (excerpt: string): number | null => {
    // The user's own words come first: "era el miércoles" fixes the day, "era el 7/1" is final.
    if (asked !== 'none') return typeof asked === 'number' ? asked : null;
    const text = context.rewrite ?? excerpt;
    if (!context.rewrite && note !== undefined && !note.includes(fold(excerpt).trim())) return null;
    const terms = dayTerms(text, todayWeekday);
    return typeof terms === 'number' ? terms : null;
  };
  return operations.map((operation) => {
    if (operation.type !== 'create' && operation.type !== 'update') return operation;
    const dueDate = sanitizeDate(operation.dueDate);
    if (dueDate === null || !operation.sourceExcerpt) return operation;
    const offset = offsetFor(operation.sourceExcerpt);
    if (offset === null) return operation;
    const corrected = new Date(todayTime + offset * DAY_MS).toISOString().slice(0, 10);
    return corrected === dueDate ? operation : { ...operation, dueDate: corrected };
  });
}
