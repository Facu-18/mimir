import type { Request, Response } from 'express';
import { UnauthenticatedError } from '../../../shared/domain/errors.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { AuthService, IssuedSession } from '../application/auth-use-cases.js';
import { loginDto, signupDto, toUserResponse } from './auth.dto.js';
import { SESSION_COOKIE, parseCookieHeader, sessionCookieOptions } from './cookies.js';

export function sessionTokenOf(req: Request): string | undefined {
  return parseCookieHeader(req.headers.cookie)[SESSION_COOKIE];
}

/** Translates HTTP into AuthService calls; the session token only ever travels in the cookie. */
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookieSecure: boolean,
  ) {}

  login = async (req: Request, res: Response): Promise<void> => {
    const dto = parseDto(loginDto, req.body);
    const session = await this.auth.login({ ...dto, ip: req.ip });
    this.setSessionCookie(res, session);
    res.json(toUserResponse(session.user));
  };

  signup = async (req: Request, res: Response): Promise<void> => {
    // Checked before parsing, so a disabled server answers the same whatever the body.
    this.auth.assertSignupEnabled();
    const dto = parseDto(signupDto, req.body);
    const { timezone, ...profile } = dto;
    const session = await this.auth.signup(timezone === undefined ? profile : { ...profile, timezone });
    this.setSessionCookie(res, session);
    res.status(201).json(toUserResponse(session.user));
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.auth.logout(sessionTokenOf(req));
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.cookieSecure));
    res.status(204).end();
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const userId = await this.auth.resolveUserId(sessionTokenOf(req));
    const user = userId ? await this.auth.currentUser(userId) : null;
    if (!user) throw new UnauthenticatedError();
    res.json(toUserResponse(user));
  };

  private setSessionCookie(res: Response, session: IssuedSession): void {
    res.cookie(SESSION_COOKIE, session.token, {
      ...sessionCookieOptions(this.cookieSecure),
      expires: session.expiresAt,
    });
  }
}
