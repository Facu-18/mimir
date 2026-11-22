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
