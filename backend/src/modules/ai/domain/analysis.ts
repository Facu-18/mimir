export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type SuggestionKind = 'UPDATE' | 'UNLINK' | 'REVIEW';

/** A task as the orchestrator sees it, with its link to the analyzed note when there is one. */
export interface ContextTask {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority | null;
  status: string;
  source: 'MANUAL' | 'AI';
  manuallyEditedAt: Date | null;
  /** Original note wording; null when the task is not linked to this note. */
  sourceExcerpt: string | null;
}

export interface PendingSuggestion {
  kind: SuggestionKind;
  taskId: string | null;
  changes: TaskFieldChanges | null;
}

export type IdeaStatus = 'KEPT' | 'CONVERTED' | 'DISMISSED';

/** An idea already stored for the note, in any status, so the AI never proposes it again. */
export interface ContextIdea {
  text: string;
  sourceExcerpt: string;
  status: IdeaStatus;
}

export interface AnalysisContext {
  note: {
    id: string;
    projectId: string;
    content: string;
    revision: number;
    lastAnalyzedRevision: number | null;
    /** When the current content was written; relative dates resolve from it. */
    editedAt: Date;
  };
  timezone: string;
  /** Hash of the current revision and of the last analyzed one, from the revision history. */
  currentHash: string | null;
  lastAnalyzedHash: string | null;
  linkedTasks: ContextTask[];
  otherTasks: ContextTask[];
  pendingSuggestions: PendingSuggestion[];
  ideas: ContextIdea[];
}

export interface TaskFieldChanges {
  title?: string;
  description?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: TaskPriority;
}

export interface PlannedCreate {
  title: string;
  description: string | null;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority | null;
  sourceExcerpt: string;
}

export interface PlannedUpdate {
  taskId: string;
  changes: TaskFieldChanges;
  sourceExcerpt: string;
}

export interface PlannedSuggestion {
  kind: SuggestionKind;
  taskId: string | null;
  changes: TaskFieldChanges | null;
  reason: string | null;
  sourceExcerpt: string | null;
}

export interface PlannedIdea {
  text: string;
  sourceExcerpt: string;
}

/** What one analysis will do, after reconciling the model's operations with stored state. */
export interface AnalysisPlan {
  /**
   * `analysis`: a full analysis. Updates apply only to AI-owned tasks, and the note
   * revision is recorded as analyzed. `instruction`: the user asked for these changes,
   * so updates apply to in-scope tasks and stamp `manuallyEditedAt`, and created tasks
   * are stamped too. The analyzed revision is left alone.
   */
  intent: 'analysis' | 'instruction';
  creates: PlannedCreate[];
  /** Automatic updates to AI-owned tasks the user never edited by hand. */
  updates: PlannedUpdate[];
  suggestions: PlannedSuggestion[];
  /** New ideas to keep as KEPT; always empty for an instruction. */
  ideas: PlannedIdea[];
  /** Operations dropped: duplicates, unknown task ids, or no real change. */
  ignored: number;
  /**
   * Instruction only: new source excerpts for the tasks at a selection the model rewrote, so
   * they stay linked to the corrected text the client writes into the note.
   */
  relinks?: PlannedRelink[];
}

export interface PlannedRelink {
  taskId: string;
  sourceExcerpt: string;
}

export interface RunStart {
  noteId: string;
  revision: number;
  mode: 'FULL' | 'INCREMENTAL' | 'CONTEXTUAL';
  provider: string;
  model: string;
}

export interface RunMetrics {
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  estimatedCostUsd: number | null;
}

export interface ApplyOutcome {
  status: 'applied' | 'stale';
  created: number;
  updated: number;
  suggested: number;
  ideas: number;
}

/** Port implemented by infrastructure. Every lookup is scoped to the note's owner. */
export interface AnalysisRepository {
  loadContext(userId: string, noteId: string): Promise<AnalysisContext | null>;
  /** Records that `revision` has the same text as an analyzed one, without a model call. */
  markAnalyzed(noteId: string, revision: number): Promise<void>;
  startRun(run: RunStart): Promise<string>;
  failRun(runId: string, error: string, metrics: RunMetrics): Promise<void>;
  /**
   * Applies the plan in one transaction, only if the note is still at `revision`.
   * Otherwise it marks the run DISCARDED and returns `stale` without writing anything else.
   */
  apply(runId: string, noteId: string, projectId: string, revision: number, plan: AnalysisPlan, metrics: RunMetrics): Promise<ApplyOutcome>;
}
