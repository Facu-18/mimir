/** Base class for expected business errors. The HTTP layer maps `code` to a status. */
export abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(
    message: string,
    /** Safe, client-facing context such as the current revision on a conflict. */
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** The AI provider failed; nothing was applied and the note is unchanged. */
export class AiUnavailableError extends DomainError {
  readonly code = 'AI_PROVIDER_ERROR';
}

/** Another analysis of the same note is still running. */
export class AnalysisInProgressError extends DomainError {
  readonly code = 'ANALYSIS_IN_PROGRESS';

  constructor(noteId: string) {
    super(`Note ${noteId} is already being analyzed`);
  }
}

/** The selected text is not in the note revision the client sent. */
export class SelectionNotFoundError extends DomainError {
  readonly code = 'SELECTION_NOT_FOUND';

  constructor() {
    super('The selected text is not part of the note');
  }
}

/** The suggestion was already accepted or rejected. */
export class SuggestionResolvedError extends DomainError {
  readonly code = 'SUGGESTION_RESOLVED';

  constructor(id: string) {
    super(`Suggestion ${id} was already resolved`);
  }
}

/** The client edited from a revision that is no longer the latest one. */
export class RevisionConflictError extends DomainError {
  readonly code = 'REVISION_CONFLICT';

  constructor(resource: string, id: string, currentRevision: number) {
    super(`${resource} ${id} changed since the revision you edited`, { currentRevision });
  }
}

export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';

  constructor(resource: string, id: string) {
    super(`${resource} ${id} was not found`);
  }
}
