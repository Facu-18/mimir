/**
 * Wire types for the Mimir API. They mirror `backend/src/modules/<module>/http/*.dto.ts`
 * and the controllers exactly; update them together. Dates are ISO strings on the wire.
 */

export interface ListResponse<T> {
  data: T[];
}

/* Projects */

export interface Project {
  id: string;
  name: string;
  description: string | null;
  emoji: string | null;
  isFavorite: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  description?: string | null;
  emoji?: string | null;
  isFavorite?: boolean;
  /** true archives the project now, false unarchives it. */
  archived?: boolean;
}

/** The API requires at least one field. */
export type UpdateProjectInput = Partial<CreateProjectInput>;

export interface ListProjectsFilter {
  /** Absent lists every project. */
  archived?: boolean;
}

/* Notes */

export interface Note {
  id: string;
  projectId: string;
  title: string | null;
  content: string;
  revision: number;
  lastAnalyzedRevision: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  title?: string | null;
  content?: string;
}

export interface SaveNoteContentInput {
  content: string;
  /** The revision the edit was based on; a stale one answers 409 REVISION_CONFLICT. */
  baseRevision: number;
}

/** `changed` is false when the content was identical and no revision was created. */
export type SavedNote = Note & { changed: boolean };

/** `POST /api/notes/:id/reset`: the blank note and how many of its tasks were deleted. */
export type ResetNote = Note & { deletedTasks: number };

/* Tasks */

export const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type TaskSource = 'MANUAL' | 'AI';

/** The note a task came from and the verbatim text the AI read it from. */
export interface TaskLink {
  noteId: string;
  sourceExcerpt: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  /** "YYYY-MM-DD", null when unknown (never invented). */
  dueDate: string | null;
  /** "HH:mm", null when unknown. */
  dueTime: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  source: TaskSource;
  manuallyEditedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Note links in link creation order; empty for a task no note produced (a manual one). */
  links: TaskLink[];
}

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority | null;
}

/** The API requires at least one field. */
export type UpdateTaskInput = Partial<CreateTaskInput>;

export interface ListTasksFilter {
  status?: TaskStatus;
}

/* AI analysis */

export type AnalysisOutcome =
  | { status: 'skipped'; reason: 'empty' | 'unchanged'; revision: number }
  | { status: 'discarded'; runId: string; revision: number }
  | { status: 'applied'; runId: string; revision: number; created: number; updated: number; suggested: number };

export interface InstructInput {
  selection: string;
  /** Character offset of the selection in the note. */
  selectionStart?: number;
  instruction: string;
  /** The revision the selection was made on (1 or greater). */
  baseRevision: number;
}

export type InstructionOutcome =
  | { status: 'discarded'; runId: string; revision: number }
  | {
      status: 'applied';
      runId: string;
      revision: number;
      /** Ids of the linked tasks the instruction was allowed to change. */
      scope: string[];
      created: number;
      updated: number;
      suggested: number;
      /** The selected text with the correction applied, for the editor to write; null when the text stays. */
      selectionRewrite?: string | null;
    };

/** The provider and model that analyze notes (`GET /api/ai/info`). */
export interface AiInfo {
  /** For example "anthropic". */
  provider: string;
  /** For example "claude-haiku-5-5". */
  model: string;
}

/* Suggestions */

export type SuggestionKind = 'UPDATE' | 'UNLINK' | 'REVIEW';
export type SuggestionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface SuggestedChanges {
  title?: string;
  description?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: TaskPriority;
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
  createdAt: string;
  resolvedAt: string | null;
}

/* Ideas */

export const IDEA_STATUSES = ['KEPT', 'CONVERTED', 'DISMISSED'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

/** A non-committal thought the analysis kept instead of turning it into a task. */
export interface Idea {
  id: string;
  noteId: string;
  text: string;
  /** The verbatim note text the idea came from. */
  sourceExcerpt: string;
  status: IdeaStatus;
  /** The task a converted idea became; null otherwise. */
  taskId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `POST /api/ideas/:id/convert`: the converted idea and the manual task linked to the note. */
export interface ConvertIdeaResponse {
  idea: Idea;
  task: Task;
}

/* Errors */

export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** Every error body is `{ error: { code, message, details? } }`. */
export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/* Auth */

/** The signed-in user, as `GET /api/auth/me` and `POST /api/auth/login` return it. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  timezone: string;
  emailVerified: boolean;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  timezone?: string;
}

/** `POST /api/auth/signup` (201): the account exists, unverified, and no session was issued. */
export interface SignupResponse {
  user: AuthUser;
  verificationRequired: true;
}

/** `POST /api/auth/reset-password`: the token from the emailed link and the new password. */
export interface ResetPasswordInput {
  token: string;
  password: string;
}

/** `GET /api/auth/options`: public switches the login and sign-up pages read. */
export interface AuthOptions {
  signupEnabled: boolean;
  /** The Google OAuth client id the sign-in button uses; null while Google sign-in is off. */
  googleClientId: string | null;
}

/** `POST /api/auth/google`: the access token the GIS token client returned, and the browser time zone. */
export interface GoogleSignInInput {
  accessToken: string;
  timezone?: string;
}

/** One entry of a 400 VALIDATION_ERROR's `details`: the Zod issue path joined by dots. */
export interface ValidationIssue {
  path: string;
  message: string;
}
