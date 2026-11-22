import type { ContextTask } from '../domain/analysis.js';

function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/**
 * True when a task's source excerpt and the selected text refer to the same part of the note:
 * one contains the other, or most of the shorter one's words appear in the longer one.
 */
export function excerptOverlaps(excerpt: string, selection: string): boolean {
  const a = words(excerpt);
  const b = words(selection);
  if (a.length === 0 || b.length === 0) return false;
  const joinedA = ` ${a.join(' ')} `;
  const joinedB = ` ${b.join(' ')} `;
  if (joinedA.includes(joinedB) || joinedB.includes(joinedA)) return true;

  const [shorter, longer] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
  const shared = shorter.filter((word) => longer.has(word)).length;
  return shared / shorter.length >= 0.6;
}

/** The linked tasks a contextual instruction may change (README §3: "actualizar solo esa tarea"). */
export function selectInstructionScope(linkedTasks: ContextTask[], selection: string): ContextTask[] {
  return linkedTasks.filter((task) => task.sourceExcerpt !== null && excerptOverlaps(task.sourceExcerpt, selection));
}
