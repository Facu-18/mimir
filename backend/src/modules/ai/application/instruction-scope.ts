import type { ContextTask } from '../domain/analysis.js';

type Span = readonly [start: number, end: number];

/** Every place `needle` occurs in `haystack`, ignoring case. */
export function findSpans(haystack: string, needle: string): Span[] {
  const text = haystack.toLowerCase();
  const target = needle.toLowerCase();
  if (target.length === 0 || target.length !== needle.length) return [];
  const spans: Span[] = [];
  for (let at = text.indexOf(target); at !== -1; at = text.indexOf(target, at + 1)) {
    spans.push([at, at + target.length]);
  }
  return spans;
}

function intersects([aStart, aEnd]: Span, [bStart, bEnd]: Span): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * The linked tasks a contextual instruction may change (README §3: "actualizar solo esa tarea").
 * Matching is by position, not by shared words: a task is in scope only when its source
 * excerpt sits in the note where the selected text is. Shared wording elsewhere in the note
 * ("Enviar el informe a María" vs "Enviar el presupuesto a Pedro") never widens the scope,
 * and an excerpt that is not found verbatim in the note is left out, so the scope only narrows.
 */
export function selectInstructionScope(
  noteContent: string,
  linkedTasks: ContextTask[],
  selection: Span[],
): ContextTask[] {
  return linkedTasks.filter((task) => {
    if (task.sourceExcerpt === null) return false;
    const excerptSpans = findSpans(noteContent, task.sourceExcerpt.trim());
    return excerptSpans.some((excerpt) => selection.some((selected) => intersects(excerpt, selected)));
  });
}

/**
 * Where the selection is. With a start offset it is that exact place; without one it is every
 * occurrence of the text. Returns no spans when the text is not there.
 */
export function locateSelection(noteContent: string, selection: string, start?: number): Span[] {
  if (start === undefined) return findSpans(noteContent, selection);
  return noteContent.slice(start, start + selection.length) === selection ? [[start, start + selection.length]] : [];
}
