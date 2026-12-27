import type { RequestHandler, Response } from 'express';

/**
 * Identifies who is making the request. Authentication is still an open decision
 * (README §13), so for now every request runs as the local user. Replacing this
 * middleware with real authentication is the only change the modules need.
 */
export function currentUser(resolveUserId: () => string): RequestHandler {
  return (_req, res, next) => {
    res.locals.userId = resolveUserId();
    next();
  };
}

export function getUserId(res: Response): string {
  const userId: unknown = res.locals.userId;
  if (typeof userId !== 'string') throw new Error('currentUser middleware did not run');
  return userId;
}
