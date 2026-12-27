export type SuggestionKind = 'UPDATE' | 'UNLINK' | 'REVIEW';
export type SuggestionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface SuggestedChanges {
  title?: string;
  description?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface Suggestion {
  id: string;
  noteId: string;
  taskId: string | null;
  /** Current title of the task, so the UI can show what the suggestion is about. */
  taskTitle: string | null;
  kind: SuggestionKind;
  changes: SuggestedChanges | null;
  reason: string | null;
  sourceExcerpt: string | null;
  status: SuggestionStatus;
  createdAt: Date;
  resolvedAt: Date | null;
}

export type ResolveResult = { status: 'resolved'; suggestion: Suggestion } | { status: 'not_found' } | { status: 'already_resolved' };

/** Port implemented by infrastructure. Every lookup is scoped to the note's owner. */
export interface SuggestionRepository {
  noteExists(userId: string, noteId: string): Promise<boolean>;
  listByNote(userId: string, noteId: string, status: SuggestionStatus): Promise<Suggestion[]>;
  /**
   * Atomically claims a PENDING suggestion and resolves it. Accepting applies it:
   * UPDATE changes the task, UNLINK removes only the note–task link (the task stays),
   * and REVIEW is just acknowledged.
   */
  resolve(userId: string, id: string, decision: 'ACCEPTED' | 'REJECTED'): Promise<ResolveResult>;
}
