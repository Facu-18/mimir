import type { ErrorRequestHandler, RequestHandler } from 'express';
import { DomainError } from '../domain/errors.js';
import { type ErrorBody, ValidationError } from './http-error.js';

const STATUS_BY_DOMAIN_CODE: Record<string, number> = {
  INVALID_VERIFICATION_TOKEN: 400,
  INVALID_RESET_TOKEN: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  INVALID_GOOGLE_CREDENTIAL: 401,
  SIGNUP_DISABLED: 403,
  EMAIL_NOT_VERIFIED: 403,
  NOT_FOUND: 404,
  GOOGLE_SIGN_IN_DISABLED: 404,
  EMAIL_TAKEN: 409,
  REVISION_CONFLICT: 409,
  ANALYSIS_IN_PROGRESS: 409,
  SUGGESTION_RESOLVED: 409,
  IDEA_RESOLVED: 409,
  SELECTION_NOT_FOUND: 422,
  TOO_MANY_ATTEMPTS: 429,
  AI_PROVIDER_ERROR: 502,
};

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ErrorBody = {
    error: { code: 'ROUTE_NOT_FOUND', message: `Route ${req.method} ${req.path} does not exist` },
  };
  res.status(404).json(body);
};

export function createErrorHandler(logger: Pick<Console, 'error'> = console): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    if (error instanceof ValidationError) {
      const body: ErrorBody = {
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message,
          details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
        },
      };
      res.status(400).json(body);
      return;
    }

    if (error instanceof DomainError) {
      const body: ErrorBody = { error: { code: error.code, message: error.message } };
      if (error.details !== undefined) body.error.details = error.details;
      res.status(STATUS_BY_DOMAIN_CODE[error.code] ?? 422).json(body);
      return;
    }

    // Malformed JSON bodies come from express.json() with a 4xx status.
    if (isClientHttpError(error)) {
      const body: ErrorBody = { error: { code: 'BAD_REQUEST', message: 'Malformed request body' } };
      res.status(error.status).json(body);
      return;
    }

    logger.error(error);
    const body: ErrorBody = { error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } };
    res.status(500).json(body);
  };
}

function isClientHttpError(error: unknown): error is { status: number } {
  if (typeof error !== 'object' || error === null || !('status' in error)) return false;
  const { status } = error;
  return typeof status === 'number' && status >= 400 && status < 500;
}
