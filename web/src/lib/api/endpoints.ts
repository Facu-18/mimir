import { request } from './http';
import type {
  AiInfo,
  AnalysisOutcome,
  AuthOptions,
  AuthResponse,
  CreateNoteInput,
  CreateProjectInput,
  ConvertIdeaResponse,
  CreateTaskInput,
  GoogleSignInInput,
  Idea,
  IdeaStatus,
  InstructInput,
  InstructionOutcome,
  ListProjectsFilter,
  ListResponse,
  ListTasksFilter,
  LoginInput,
  Note,
  Project,
  SaveNoteContentInput,
  SignupInput,
  SignupResponse,
  ResetNote,
  ResetPasswordInput,
  SavedNote,
  Suggestion,
  SuggestionStatus,
  Task,
  UpdateProjectInput,
  UpdateTaskInput,
} from './types';

const id = (value: string) => encodeURIComponent(value);
const unwrap = <T>(list: ListResponse<T>): T[] => list.data;

export const projectsApi = {
  list: (filter: ListProjectsFilter = {}) =>
    request<ListResponse<Project>>('/projects', { query: { archived: filter.archived } }).then(unwrap),
  get: (projectId: string) => request<Project>(`/projects/${id(projectId)}`),
  create: (input: CreateProjectInput) => request<Project>('/projects', { method: 'POST', body: input }),
  update: (projectId: string, input: UpdateProjectInput) =>
    request<Project>(`/projects/${id(projectId)}`, { method: 'PATCH', body: input }),
  remove: (projectId: string) => request<void>(`/projects/${id(projectId)}`, { method: 'DELETE' }),
};

export const notesApi = {
  listByProject: (projectId: string) =>
    request<ListResponse<Note>>(`/projects/${id(projectId)}/notes`).then(unwrap),
  create: (projectId: string, input: CreateNoteInput = {}) =>
    request<Note>(`/projects/${id(projectId)}/notes`, { method: 'POST', body: input }),
  get: (noteId: string) => request<Note>(`/notes/${id(noteId)}`),
  /** Send null to clear the title. */
  rename: (noteId: string, title: string | null) =>
    request<Note>(`/notes/${id(noteId)}`, { method: 'PATCH', body: { title } }),
  saveContent: (noteId: string, input: SaveNoteContentInput) =>
    request<SavedNote>(`/notes/${id(noteId)}/content`, { method: 'PUT', body: input }),
  /** "Start over": empties the note and deletes the tasks, ideas and suggestions it produced. */
  reset: (noteId: string, input: { baseRevision: number }) =>
    request<ResetNote>(`/notes/${id(noteId)}/reset`, { method: 'POST', body: input }),
  remove: (noteId: string) => request<void>(`/notes/${id(noteId)}`, { method: 'DELETE' }),
  /** Only the tasks linked to this note, each with its links. */
  tasks: (noteId: string) => request<ListResponse<Task>>(`/notes/${id(noteId)}/tasks`).then(unwrap),
};

export const tasksApi = {
  listByProject: (projectId: string, filter: ListTasksFilter = {}) =>
    request<ListResponse<Task>>(`/projects/${id(projectId)}/tasks`, { query: { status: filter.status } }).then(
      unwrap,
    ),
  create: (projectId: string, input: CreateTaskInput) =>
    request<Task>(`/projects/${id(projectId)}/tasks`, { method: 'POST', body: input }),
  get: (taskId: string) => request<Task>(`/tasks/${id(taskId)}`),
  update: (taskId: string, input: UpdateTaskInput) =>
    request<Task>(`/tasks/${id(taskId)}`, { method: 'PATCH', body: input }),
  remove: (taskId: string) => request<void>(`/tasks/${id(taskId)}`, { method: 'DELETE' }),
};

export const analysisApi = {
  /** Run 10 s after the last edit or on "Generate tasks" (README §5). */
  analyze: (noteId: string) => request<AnalysisOutcome>(`/notes/${id(noteId)}/analyze`, { method: 'POST' }),
  /** Contextual instruction on selected text (README §4.6). */
  instruct: (noteId: string, input: InstructInput) =>
    request<InstructionOutcome>(`/notes/${id(noteId)}/instruct`, { method: 'POST', body: input }),
};

export const aiApi = {
  /** Which provider and model extract the tasks. */
  info: () => request<AiInfo>('/ai/info'),
};

export const suggestionsApi = {
  /** The API lists PENDING suggestions when no status is given. */
  list: (noteId: string, status?: SuggestionStatus) =>
    request<ListResponse<Suggestion>>(`/notes/${id(noteId)}/suggestions`, { query: { status } }).then(unwrap),
  accept: (suggestionId: string) =>
    request<Suggestion>(`/suggestions/${id(suggestionId)}/accept`, { method: 'POST' }),
  reject: (suggestionId: string) =>
    request<Suggestion>(`/suggestions/${id(suggestionId)}/reject`, { method: 'POST' }),
};

export const ideasApi = {
  /** The API lists KEPT ideas when no status is given. */
  list: (noteId: string, status?: IdeaStatus) =>
    request<ListResponse<Idea>>(`/notes/${id(noteId)}/ideas`, { query: { status } }).then(unwrap),
  /** Creates a manual task linked to the note; a resolved idea answers 409 IDEA_RESOLVED. */
  convert: (ideaId: string) => request<ConvertIdeaResponse>(`/ideas/${id(ideaId)}/convert`, { method: 'POST' }),
  dismiss: (ideaId: string) => request<Idea>(`/ideas/${id(ideaId)}/dismiss`, { method: 'POST' }),
};

export const authApi = {
  /**
   * 401 INVALID_CREDENTIALS for a wrong email or password, 403 EMAIL_NOT_VERIFIED for a right
   * password on an unconfirmed account, 429 TOO_MANY_ATTEMPTS when rate limited.
   */
  login: (input: LoginInput) => request<AuthResponse>('/auth/login', { method: 'POST', body: input }),
  /** 204; the server deletes the refresh token family and clears both httpOnly cookies. */
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  /** The signed-in user, or 401 UNAUTHENTICATED. The web never reads the cookies itself. */
  me: () => request<AuthResponse>('/auth/me'),
  /** 201 with no session; 403 SIGNUP_DISABLED, 409 EMAIL_TAKEN, 400 VALIDATION_ERROR with field details. */
  signup: (input: SignupInput) => request<SignupResponse>('/auth/signup', { method: 'POST', body: input }),
  /** Signs the user in (sets the cookies); 400 INVALID_VERIFICATION_TOKEN when unknown, used or expired. */
  verifyEmail: (token: string) => request<AuthResponse>('/auth/verify-email', { method: 'POST', body: { token } }),
  /** Always 202 with no body, whether or not the account exists (no account enumeration). */
  resendVerification: (email: string) =>
    request<void>('/auth/resend-verification', { method: 'POST', body: { email } }),
  options: () => request<AuthOptions>('/auth/options'),
  /**
   * Signs in with a Google access token, which the backend verifies with Google (sets the cookies):
   * 200 for an existing, linked or new account; 401 INVALID_GOOGLE_CREDENTIAL, 409 EMAIL_TAKEN when the email belongs to another Google account,
   * 403 SIGNUP_DISABLED when no account uses the
   * email and sign-up is off, 404 GOOGLE_SIGN_IN_DISABLED, 400 VALIDATION_ERROR.
   */
  google: (input: GoogleSignInInput) => request<AuthResponse>('/auth/google', { method: 'POST', body: input }),
  /** Always 202 with no body, whether or not the account exists; 400 VALIDATION_ERROR for an invalid email. */
  forgotPassword: (email: string) => request<void>('/auth/forgot-password', { method: 'POST', body: { email } }),
  /**
   * Sets the new password and signs the user in (sets the cookies); 400 INVALID_RESET_TOKEN when
   * unknown, used or expired, 400 VALIDATION_ERROR with field details for a rejected password.
   */
  resetPassword: (input: ResetPasswordInput) =>
    request<AuthResponse>('/auth/reset-password', { method: 'POST', body: input }),
};
