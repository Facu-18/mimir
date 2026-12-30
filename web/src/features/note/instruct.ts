import { ApiError } from '@/lib/api/http';
import type { InstructionOutcome, Task } from '@/lib/api/types';

/** What the Ask Mimir popover shows after an instruction. */
export type InstructResult =
  | { kind: 'applied'; tasks: Task[]; created: number; updated: number; suggested: number; noteCorrected: boolean }
  | { kind: 'message'; tone: 'info' | 'error'; message: string };

export function instructErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'REVISION_CONFLICT':
        return 'The note changed while you were asking. Select the text again.';
      case 'SELECTION_NOT_FOUND':
        return 'Mimir couldn’t find this text in the saved note. Select it again.';
      case 'ANALYSIS_IN_PROGRESS':
        return 'Mimir is still reading this note. Try again in a moment.';
      case 'AI_PROVIDER_ERROR':
        return 'Mimir is unavailable right now. Your note is safe; try again later.';
      case 'NETWORK_ERROR':
        return 'Mimir is offline. Your note is safe; try again later.';
      case 'VALIDATION_ERROR':
        return error.message;
      default:
        break;
    }
  }
  return 'Something went wrong. Try again.';
}

/**
 * Maps an instruction outcome to what the popover shows, given the refreshed tasks and whether the
 * corrected fragment was written into the note.
 */
export function describeOutcome(outcome: InstructionOutcome, tasks: readonly Task[], noteCorrected = false): InstructResult {
  if (outcome.status === 'discarded') {
    return { kind: 'message', tone: 'info', message: 'The note changed while Mimir was working, so nothing was applied.' };
  }
  const { created, updated, suggested } = outcome;
  if (created + updated + suggested === 0 && !noteCorrected) {
    return { kind: 'message', tone: 'info', message: 'Nothing needed to change for this text.' };
  }
  const scope = new Set(outcome.scope);
  return { kind: 'applied', tasks: tasks.filter((task) => scope.has(task.id)), created, updated, suggested, noteCorrected };
}

/** "1 task updated · 1 suggestion to review · note text corrected" */
export function summarizeChanges({
  created,
  updated,
  suggested,
  noteCorrected = false,
}: {
  created: number;
  updated: number;
  suggested: number;
  noteCorrected?: boolean;
}): string {
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (updated) parts.push(`${plural(updated, 'task')} updated`);
  if (created) parts.push(`${plural(created, 'task')} created`);
  if (suggested) parts.push(`${plural(suggested, 'suggestion')} to review`);
  if (noteCorrected) parts.push('note text corrected');
  return parts.join(' · ');
}
