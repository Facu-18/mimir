import type { AnalysisPrompt } from '../domain/ai-provider.js';
import type { AnalysisContext, ContextTask } from '../domain/analysis.js';

/** Caps how many unlinked project tasks go into the prompt for duplicate detection. */
const MAX_OTHER_TASKS = 200;
/** Caps how many stored ideas go into the prompt, keeping the newest. */
const MAX_IDEAS = 100;

export interface PromptTask {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  dueTime: string | null;
  priority: string | null;
  status: string;
  /** Present when the task is linked to this note. */
  sourceExcerpt: string | null;
}

export interface PromptInput {
  noteContent: string;
  /** The note's last edit, as a local date-time in the user's zone, e.g. "2026-11-22 (Sunday) 10:15". */
  referenceDateTime: string;
  timezone: string;
  /** Today and the next days with their weekdays (`formatUpcomingCalendar`), one per line. */
  calendar: string;
  linkedTasks: PromptTask[];
  /** Other tasks in the project, so the model does not create duplicates of them. */
  otherTasks: PromptTask[];
  /** Texts of the note's stored ideas in any status, so the model does not propose them again. */
  ideas: string[];
}

const SYSTEM = `You turn a person's free-form note into a list of tasks for a task manager.
The note may be in any language. Write task titles and descriptions in the note's language.

Return operations that reconcile the note with the existing tasks:
- "create": a task the note asks for that no existing task covers.
- "update": the note now says something different about a linked task (for example a new date). Only send fields that changed; use null for every field that stays the same.
- "unlink": a linked task whose text is no longer in the note.
- "review": something ambiguous the person should look at, such as two tasks that look like duplicates.
- "idea": a thought with no commitment ("Idea: …", "quizás", "podríamos probar", "estaría bueno"). text is the idea, short.

Rules:
- Never invent information. If the note does not state a date, time, description, or priority, use null.
- Resolve relative dates ("mañana", "el jueves", "next week") against the reference date and time zone given, and output dueDate as YYYY-MM-DD and dueTime as 24-hour HH:mm.
- Look relative dates up in the calendar given; never compute a weekday yourself. "el jueves" is the first Thursday in the calendar after today.
- sourceExcerpt must be the exact text from the note that the task comes from, keeping the original wording of relative dates.
- Never create a task that duplicates an existing one, linked or not. Prefer "update" or no operation.
- When the note adds or changes a date, time, or detail of a task already listed as linked, send "update" with that task's id, never a new "create".
- A linked task whose sourceExcerpt no longer appears word for word in the note was edited by the person (for example "jueves" became "miércoles"). Find its new wording and send "update" with that new text as sourceExcerpt and every field the edit changed, such as the new dueDate.
- Never send both a task and an idea for the same text. Never repeat a listed idea.
- Use only task ids that appear in the context. Do not change task status.
- If the note contains no actionable tasks and nothing changed, return an empty operations list.`;

function formatTask(task: PromptTask): string {
  return JSON.stringify(task);
}

export function buildAnalysisPrompt(input: PromptInput): AnalysisPrompt {
  const user = [
    `Reference date and time (when the note was last edited): ${input.referenceDateTime}`,
    `Time zone: ${input.timezone}`,
    '',
    ...calendarBlock(input.calendar),
    'Tasks linked to this note (JSON, one per line):',
    input.linkedTasks.length ? input.linkedTasks.map(formatTask).join('\n') : '(none)',
    '',
    'Other tasks in the same project (JSON, one per line):',
    input.otherTasks.length ? input.otherTasks.map(formatTask).join('\n') : '(none)',
    '',
    'Ideas already kept, converted, or dismissed (never repeat them):',
    input.ideas.length ? input.ideas.map((idea) => `- ${idea}`).join('\n') : '(none)',
    '',
    '<note>',
    input.noteContent,
    '</note>',
  ].join('\n');

  return { system: SYSTEM, user };
}

const INSTRUCTION_SYSTEM = `You apply one instruction from a person to the tasks that come from a fragment of their note.
The person selected the fragment and wrote the instruction. Write in the note's language.

Return operations that carry out the instruction and nothing else:
- "update": change a task listed below as in scope. Only send fields the instruction changes; use null for every field that stays the same.
- "create": a new task, only when the instruction asks for one (for example "split this into two tasks").
- "unlink": a task in scope that the instruction says is not a task (for example "this is only an idea").
- "review": the instruction is ambiguous or cannot be done; explain why in reason.

Also return selectionRewrite:
- When the instruction says the fragment itself is wrong (for example "I got it wrong, it was Wednesday" or "the name is Pedro, not Juan"), the whole selected fragment rewritten with that correction. Change only the words the correction needs and keep every other character exactly as written: wording, accents, punctuation, Markdown and line breaks.
- Otherwise null: when the instruction only adds or changes task details the fragment does not state (a description, a priority, a time it never mentions), or asks to split, unlink or review.

Rules:
- Touch only the tasks listed as in scope. Never change other tasks. Change the note only through selectionRewrite.
- Never invent information. If neither the fragment nor the instruction states a value, use null. For a missing date, look for it in the fragment, resolved against the reference date and time zone by looking it up in the calendar given (never compute a weekday yourself); if there is none, return "review".
- Output dueDate as YYYY-MM-DD and dueTime as 24-hour HH:mm. Do not change task status.
- sourceExcerpt must be text from the selected fragment.`;

export interface InstructionPromptInput {
  selection: string;
  instruction: string;
  referenceDateTime: string;
  timezone: string;
  calendar: string;
  /** Linked tasks whose source overlaps the selection: the only ones that may change. */
  scopedTasks: PromptTask[];
}

/** Minimal context for a contextual instruction (README §4.6): fragment, instruction, scoped tasks. */
export function buildInstructionPrompt(input: InstructionPromptInput): AnalysisPrompt {
  const user = [
    `Reference date and time (when the note was last edited): ${input.referenceDateTime}`,
    `Time zone: ${input.timezone}`,
    '',
    ...calendarBlock(input.calendar),
    'Tasks in scope (JSON, one per line):',
    input.scopedTasks.length ? input.scopedTasks.map(formatTask).join('\n') : '(none: the fragment has no task yet)',
    '',
    '<selected_fragment>',
    input.selection,
    '</selected_fragment>',
    '',
    '<instruction>',
    input.instruction,
    '</instruction>',
  ].join('\n');

  return { system: INSTRUCTION_SYSTEM, user };
}

export function toPromptTask(task: ContextTask): PromptTask {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    priority: task.priority,
    status: task.status,
    sourceExcerpt: task.sourceExcerpt,
  };
}

export function toPromptInput(context: AnalysisContext): PromptInput {
  return {
    noteContent: context.note.content,
    referenceDateTime: formatReferenceDateTime(context.note.editedAt, context.timezone),
    timezone: context.timezone,
    calendar: formatUpcomingCalendar(context.note.editedAt, context.timezone),
    linkedTasks: context.linkedTasks.map(toPromptTask),
    otherTasks: context.otherTasks.slice(0, MAX_OTHER_TASKS).map(toPromptTask),
    ideas: context.ideas.slice(-MAX_IDEAS).map((idea) => idea.text),
  };
}

/** Formats an instant as the local date-time the model should treat as "now". */
export function formatReferenceDateTime(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} (${get('weekday')}) ${get('hour')}:${get('minute')}`;
}

function calendarBlock(calendar: string): string[] {
  return ['Calendar (look relative dates up here):', '<calendar>', calendar, '</calendar>', ''];
}

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * Today (in the user's zone) and the next `days` days, one per line:
 * "Thursday / jueves = 2026-11-26". Small local models get weekday arithmetic wrong, so the
 * prompt hands them the answers. Naming the weekday in the notes' language as well as English
 * lets the model match "el jueves" directly; with English names only, Qwen 2.5 7B still
 * picked the wrong Thursday in a live check.
 */
export function formatUpcomingCalendar(instant: Date, timezone: string, days = 14): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  // Calendar-date math in UTC, so no zone or DST shift can skip or repeat a day.
  const today = Date.UTC(get('year'), get('month') - 1, get('day'));
  const lines: string[] = [];
  for (let offset = 0; offset <= days; offset++) {
    const date = new Date(today + offset * 86_400_000);
    const label = offset === 0 ? ' (today / hoy)' : offset === 1 ? ' (tomorrow / mañana)' : '';
    const weekday = date.getUTCDay();
    lines.push(`${WEEKDAYS_EN[weekday]} / ${WEEKDAYS_ES[weekday]}${label} = ${date.toISOString().slice(0, 10)}`);
  }
  return lines.join('\n');
}
