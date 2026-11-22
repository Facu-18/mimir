import type {
  AnalysisContext,
  AnalysisPlan,
  ContextTask,
  PendingSuggestion,
  PlannedSuggestion,
  TaskFieldChanges,
} from '../domain/analysis.js';
import { type AiOperation, sanitizeDate, sanitizeText, sanitizeTime } from './ai-operations.js';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 5000;
const EXCERPT_MAX = 2000;

/** Compares titles ignoring case, accents, punctuation, and spacing. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The AI may change a task directly only if it created it and the user never edited it. */
export function isAiOwned(task: ContextTask): boolean {
  return task.source === 'AI' && task.manuallyEditedAt === null;
}

export interface ReconcileOptions {
  /**
   * Contextual instruction (README §4.6): only these linked tasks may change, and since the
   * user explicitly asked, their updates apply directly. Omitted for a full analysis.
   */
  instructionScope?: ReadonlySet<string>;
}

/**
 * Turns the model's operations into a safe plan (user decision "automático con resguardo"):
 * new tasks are created, AI-owned tasks are updated, and anything touching a manually
 * edited task, an unlink, or a review becomes a suggestion. Nothing is ever deleted.
 */
export function reconcile(operations: AiOperation[], context: AnalysisContext, options: ReconcileOptions = {}): AnalysisPlan {
  const scope = options.instructionScope;
  const plan: AnalysisPlan = { intent: scope ? 'instruction' : 'analysis', creates: [], updates: [], suggestions: [], ignored: 0 };
  const linked = new Map(
    context.linkedTasks.filter((task) => !scope || scope.has(task.id)).map((task) => [task.id, task]),
  );
  const known = scope ? new Set(linked.keys()) : new Set([...linked.keys(), ...context.otherTasks.map((task) => task.id)]);
  const canApplyDirectly = (task: ContextTask) => (scope ? true : isAiOwned(task));
  const seenTitles = new Set([...context.linkedTasks, ...context.otherTasks].map((task) => normalizeTitle(task.title)));
  const updatedTaskIds = new Set<string>();

  const suggest = (suggestion: PlannedSuggestion) => {
    const repeated =
      isAlreadyPending(suggestion, context.pendingSuggestions) ||
      plan.suggestions.some((planned) => sameSuggestion(planned, suggestion));
    if (repeated) plan.ignored += 1;
    else plan.suggestions.push(suggestion);
  };

  for (const operation of operations) {
    switch (operation.type) {
      case 'create': {
        const title = sanitizeText(operation.title, TITLE_MAX);
        const key = title === null ? '' : normalizeTitle(title);
        if (title === null || key === '' || seenTitles.has(key)) {
          plan.ignored += 1;
          break;
        }
        seenTitles.add(key);
        plan.creates.push({
          title,
          description: sanitizeText(operation.description, DESCRIPTION_MAX),
          dueDate: sanitizeDate(operation.dueDate),
          dueTime: sanitizeTime(operation.dueTime),
          priority: operation.priority,
          sourceExcerpt: sanitizeText(operation.sourceExcerpt, EXCERPT_MAX) ?? title,
        });
        break;
      }

      case 'update': {
        const task = linked.get(operation.taskId);
        // Only tasks linked to this note can change, and each task at most once per run.
        if (!task || updatedTaskIds.has(task.id)) {
          plan.ignored += 1;
          break;
        }
        const changes = diffChanges(task, {
          title: sanitizeText(operation.title, TITLE_MAX),
          description: sanitizeText(operation.description, DESCRIPTION_MAX),
          dueDate: sanitizeDate(operation.dueDate),
          dueTime: sanitizeTime(operation.dueTime),
          priority: operation.priority,
        });
        if (!changes) {
          plan.ignored += 1;
          break;
        }
        updatedTaskIds.add(task.id);
        const sourceExcerpt = sanitizeText(operation.sourceExcerpt, EXCERPT_MAX) ?? task.sourceExcerpt ?? task.title;
        if (canApplyDirectly(task)) plan.updates.push({ taskId: task.id, changes, sourceExcerpt });
        else suggest({ kind: 'UPDATE', taskId: task.id, changes, reason: null, sourceExcerpt });
        break;
      }

      case 'unlink': {
        if (!linked.has(operation.taskId)) {
          plan.ignored += 1;
          break;
        }
        suggest({
          kind: 'UNLINK',
          taskId: operation.taskId,
          changes: null,
          reason: sanitizeText(operation.reason, DESCRIPTION_MAX),
          sourceExcerpt: null,
        });
        break;
      }

      case 'review': {
        suggest({
          kind: 'REVIEW',
          taskId: operation.taskId !== null && known.has(operation.taskId) ? operation.taskId : null,
          changes: null,
          reason: sanitizeText(operation.reason, DESCRIPTION_MAX),
          sourceExcerpt: null,
        });
        break;
      }
    }
  }

  return plan;
}

/** Keeps only proposed values that are present and differ from the task. Null never clears a field. */
function diffChanges(
  task: ContextTask,
  proposed: { [K in keyof TaskFieldChanges]-?: TaskFieldChanges[K] | null },
): TaskFieldChanges | null {
  const changes: TaskFieldChanges = {};
  if (proposed.title !== null && proposed.title !== task.title) changes.title = proposed.title;
  if (proposed.description !== null && proposed.description !== task.description) changes.description = proposed.description;
  if (proposed.dueDate !== null && proposed.dueDate !== task.dueDate) changes.dueDate = proposed.dueDate;
  if (proposed.dueTime !== null && proposed.dueTime !== task.dueTime) changes.dueTime = proposed.dueTime;
  if (proposed.priority !== null && proposed.priority !== task.priority) changes.priority = proposed.priority;
  return Object.keys(changes).length > 0 ? changes : null;
}

function sameSuggestion(a: PendingSuggestion, b: PendingSuggestion): boolean {
  return a.kind === b.kind && a.taskId === b.taskId && stableJson(a.changes) === stableJson(b.changes);
}

/** Avoids asking the user the same thing again on every analysis. */
function isAlreadyPending(suggestion: PlannedSuggestion, pending: PendingSuggestion[]): boolean {
  // A review is free text, so one open review per task (or per note) is enough.
  if (suggestion.kind === 'REVIEW') return pending.some((p) => p.kind === 'REVIEW' && p.taskId === suggestion.taskId);
  return pending.some((p) => sameSuggestion(p, suggestion));
}

function stableJson(value: TaskFieldChanges | null): string {
  if (value === null) return 'null';
  return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));
}
