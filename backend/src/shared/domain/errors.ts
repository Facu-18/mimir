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

/** The request has no valid, unexpired session. */
export class UnauthenticatedError extends DomainError {
  readonly code = 'UNAUTHENTICATED';

  constructor() {
    super('You need to log in');
  }
}

/** Wrong email or password. One message for both, so it does not reveal which accounts exist. */
export class InvalidCredentialsError extends DomainError {
  readonly code = 'INVALID_CREDENTIALS';

  constructor() {
    super('Invalid email or password');
  }
}

/** Too many failed logins for this email or client in the current window. */
export class TooManyAttemptsError extends DomainError {
  readonly code = 'TOO_MANY_ATTEMPTS';

  constructor(retryAfterSeconds: number) {
    super('Too many failed login attempts. Try again later', { retryAfterSeconds });
  }
}

/** Sign-up is turned off on this server (SIGNUP_ENABLED is not true). */
export class SignupDisabledError extends DomainError {
  readonly code = 'SIGNUP_DISABLED';

  constructor() {
    super('Sign-up is disabled');
  }
}

/** The password matched, but the user has not confirmed their email yet. */
export class EmailNotVerifiedError extends DomainError {
  readonly code = 'EMAIL_NOT_VERIFIED';

  constructor() {
    super('Confirm your email before logging in');
  }
}

/** The verification link is unknown, already used, or expired. */
export class InvalidVerificationTokenError extends DomainError {
  readonly code = 'INVALID_VERIFICATION_TOKEN';

  constructor() {
    super('This verification link is invalid or has expired');
  }
}

/** The password reset link is unknown, already used, or expired. */
export class InvalidResetTokenError extends DomainError {
  readonly code = 'INVALID_RESET_TOKEN';

  constructor() {
    super('This password reset link is invalid or has expired');
  }
}

/** The Google credential is malformed, badly signed, for another client, expired, or its email is unverified. */
export class InvalidGoogleCredentialError extends DomainError {
  readonly code = 'INVALID_GOOGLE_CREDENTIAL';

  constructor() {
    super('The Google sign-in could not be verified');
  }
}

/** Google sign-in is turned off on this server (GOOGLE_CLIENT_ID is not set). */
export class GoogleSignInDisabledError extends DomainError {
  readonly code = 'GOOGLE_SIGN_IN_DISABLED';

  constructor() {
    super('Google sign-in is not enabled');
  }
}

/** Another user already has this email. */
export class EmailTakenError extends DomainError {
  readonly code = 'EMAIL_TAKEN';

  constructor() {
    super('An account with this email already exists');
  }
}
