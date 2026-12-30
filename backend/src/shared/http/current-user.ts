import type { Request, RequestHandler, Response } from 'express';
import { UnauthenticatedError } from '../domain/errors.js';

/** Resolves the signed-in user's id from a request, or null when it carries no valid access token. */
export type Authenticate = (req: Request) => Promise<string | null>;

/**
 * Requires a signed-in user for every route after it and stores their id in `res.locals.userId`.
 * Requests without a valid, unexpired access token get 401 UNAUTHENTICATED, which the web answers
 * by calling `POST /api/auth/refresh` and retrying.
 */
export function currentUser(authenticate: Authenticate): RequestHandler {
  return async (req, res, next) => {
    const userId = await authenticate(req);
    if (!userId) throw new UnauthenticatedError();
    res.locals.userId = userId;
    next();
  };
}

export function getUserId(res: Response): string {
  const userId: unknown = res.locals.userId;
  if (typeof userId !== 'string') throw new Error('currentUser middleware did not run');
  return userId;
}
