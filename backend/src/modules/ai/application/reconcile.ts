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
  const plan: AnalysisPlan = {
    intent: scope ? 'instruction' : 'analysis',
    creates: [],
    updates: [],
    suggestions: [],
    ideas: [],
    ignored: 0,
  };
  const linked = new Map(
    context.linkedTasks.filter((task) => !scope || scope.has(task.id)).map((task) => [task.id, task]),
  );
  const known = scope ? new Set(linked.keys()) : new Set([...linked.keys(), ...context.otherTasks.map((task) => task.id)]);
  const canApplyDirectly = (task: ContextTask) => (scope ? true : isAiOwned(task));
  const seenTitles = new Set([...context.linkedTasks, ...context.otherTasks].map((task) => normalizeTitle(task.title)));
  const updatedTaskIds = new Set<string>();
  const ideaOperations: Extract<AiOperation, { type: 'idea' }>[] = [];

  const suggest = (suggestion: PlannedSuggestion) => {
    const repeated =
      isAlreadyPending(suggestion, context.pendingSuggestions) ||
      plan.suggestions.some((planned) => sameSuggestion(planned, suggestion));
    if (repeated) plan.ignored += 1;
    else plan.suggestions.push(suggestion);
  };

  /** One change per task per run: AI-owned tasks change directly, any other task gets a suggestion. */
  const changeTask = (task: ContextTask, operation: FieldOperation) => {
    if (updatedTaskIds.has(task.id)) {
      plan.ignored += 1;
      return;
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
      return;
    }
    updatedTaskIds.add(task.id);
    const sourceExcerpt = sanitizeText(operation.sourceExcerpt, EXCERPT_MAX) ?? task.sourceExcerpt ?? task.title;
    if (canApplyDirectly(task)) plan.updates.push({ taskId: task.id, changes, sourceExcerpt });
    else suggest({ kind: 'UPDATE', taskId: task.id, changes, reason: null, sourceExcerpt });
  };

  for (const operation of operations) {
    switch (operation.type) {
      case 'create': {
        const title = sanitizeText(operation.title, TITLE_MAX);
        const key = title === null ? '' : normalizeTitle(title);
        if (title === null || key === '') {
          plan.ignored += 1;
          break;
        }
        // Small models often re-send a task already linked to this note as a create (for
        // example to add its date): treat it as an update of that task instead of dropping it.
        const match = findLinkedMatch(context.linkedTasks, key, sanitizeText(operation.sourceExcerpt, EXCERPT_MAX));
        if (match) {
          const scoped = linked.get(match.id);
          // A title that only differs in case, accents, or punctuation is not a change.
          const sameTitle = key === normalizeTitle(match.title);
          if (scoped) changeTask(scoped, sameTitle ? { ...operation, title: null } : operation);
          else plan.ignored += 1;
          break;
        }
        if (seenTitles.has(key)) {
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
        if (!task) {
          plan.ignored += 1;
          break;
        }
        changeTask(task, operation);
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

      case 'idea': {
        // An instruction changes tasks of one fragment; it never keeps ideas.
        if (scope) plan.ignored += 1;
        else ideaOperations.push(operation);
        break;
      }
    }
  }

  // Ideas go last, so a task created in this run wins over an idea about the same text.
  for (const operation of ideaOperations) {
    const text = sanitizeText(operation.text, TITLE_MAX);
    const key = text === null ? '' : normalizeTitle(text);
    if (text === null || key === '') {
      plan.ignored += 1;
      continue;
    }
    const sourceExcerpt = sanitizeText(operation.sourceExcerpt, EXCERPT_MAX) ?? text;
    const ideas = [...context.ideas, ...plan.ideas];
    const taskExcerpts = [
      ...context.linkedTasks.flatMap((task) => (task.sourceExcerpt === null ? [] : [task.sourceExcerpt])),
      ...plan.creates.map((create) => create.sourceExcerpt),
    ];
    const repeated =
      ideas.some((idea) => normalizeTitle(idea.text) === key || excerptsOverlap(idea.sourceExcerpt, sourceExcerpt)) ||
      taskExcerpts.some((excerpt) => excerptsOverlap(excerpt, sourceExcerpt));
    if (repeated) plan.ignored += 1;
    else plan.ideas.push({ text, sourceExcerpt });
  }

  return plan;
}

/** The task fields an update or a folded create proposes; null means unchanged. */
type FieldOperation = Omit<Extract<AiOperation, { type: 'create' | 'update' }>, 'type' | 'taskId' | 'title'> & {
  title: string | null;
};

/** Shortest normalized excerpt that may identify a task, so short fragments never match by chance. */
const EXCERPT_MATCH_MIN = 8;

/**
 * Finds the linked task a create really refers to: first by normalized title, then by
 * excerpts that contain one another. Ties go to the first linked task in context order.
 */
function findLinkedMatch(tasks: ContextTask[], titleKey: string, excerpt: string | null): ContextTask | undefined {
  const byTitle = tasks.find((task) => normalizeTitle(task.title) === titleKey);
  if (byTitle || excerpt === null) return byTitle;
  return tasks.find((task) => task.sourceExcerpt !== null && excerptsOverlap(task.sourceExcerpt, excerpt));
}

/** Two excerpts point to the same note text when one contains the other, normalized, with at least 8 characters. */
function excerptsOverlap(a: string, b: string): boolean {
  const [first, second] = [normalizeTitle(a), normalizeTitle(b)];
  const [shorter, longer] = first.length <= second.length ? [first, second] : [second, first];
  return shorter.length >= EXCERPT_MATCH_MIN && longer.includes(shorter);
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
