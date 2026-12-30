import type { Request, Response } from 'express';
import { UnauthenticatedError } from '../../../shared/domain/errors.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { AuthService, IssuedSession } from '../application/auth-use-cases.js';
import {
  forgotPasswordDto,
  googleSignInDto,
  loginDto,
  resendVerificationDto,
  resetPasswordDto,
  signupDto,
  toUserResponse,
  verifyEmailDto,
} from './auth.dto.js';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessCookieOptions,
  parseCookieHeader,
  refreshCookieOptions,
} from './cookies.js';

export function accessTokenOf(req: Request): string | undefined {
  return parseCookieHeader(req.headers.cookie)[ACCESS_COOKIE];
}

export function refreshTokenOf(req: Request): string | undefined {
  return parseCookieHeader(req.headers.cookie)[REFRESH_COOKIE];
}

/** Translates HTTP into AuthService calls; tokens only ever travel in httpOnly cookies. */
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookieSecure: boolean,
  ) {}

  options = (_req: Request, res: Response): void => {
    res.json({ signupEnabled: this.auth.signupEnabled, googleClientId: this.auth.googleClientId });
  };

  google = async (req: Request, res: Response): Promise<void> => {
    // Checked before parsing, so a server without Google sign-in answers the same whatever the body.
    this.auth.assertGoogleSignInEnabled();
    const { accessToken, timezone } = parseDto(googleSignInDto, req.body);
    const session = await this.auth.signInWithGoogle(timezone === undefined ? { accessToken } : { accessToken, timezone });
    this.setSessionCookies(res, session);
    // 200 for every outcome (existing, linked, or created account), like login.
    res.json(toUserResponse(session.user));
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const dto = parseDto(loginDto, req.body);
    const session = await this.auth.login({ ...dto, ip: req.ip });
    this.setSessionCookies(res, session);
    res.json(toUserResponse(session.user));
  };

  signup = async (req: Request, res: Response): Promise<void> => {
    // Checked before parsing, so a disabled server answers the same whatever the body.
    this.auth.assertSignupEnabled();
    const dto = parseDto(signupDto, req.body);
    const { timezone, ...profile } = dto;
    const user = await this.auth.signup(timezone === undefined ? profile : { ...profile, timezone });
    res.status(201).json({ ...toUserResponse(user), verificationRequired: true });
  };

  verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const { token } = parseDto(verifyEmailDto, req.body);
    const session = await this.auth.verifyEmail(token);
    this.setSessionCookies(res, session);
    res.json(toUserResponse(session.user));
  };

  resendVerification = async (req: Request, res: Response): Promise<void> => {
    const { email } = parseDto(resendVerificationDto, req.body);
    await this.auth.resendVerification(email);
    res.status(202).end();
  };

  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const { email } = parseDto(forgotPasswordDto, req.body);
    await this.auth.requestPasswordReset(email);
    res.status(202).end();
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    // Parsed before the token is claimed, so an invalid password leaves the link usable.
    const { token, password } = parseDto(resetPasswordDto, req.body);
    const session = await this.auth.resetPassword(token, password);
    this.setSessionCookies(res, session);
    res.json(toUserResponse(session.user));
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    let session: IssuedSession;
    try {
      session = await this.auth.refresh(refreshTokenOf(req));
    } catch (error) {
      if (error instanceof UnauthenticatedError) this.clearSessionCookies(res);
      throw error;
    }
    this.setSessionCookies(res, session);
    res.json(toUserResponse(session.user));
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.auth.logout(refreshTokenOf(req));
    this.clearSessionCookies(res);
    res.status(204).end();
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const userId = await this.auth.authenticate(accessTokenOf(req));
    const user = userId ? await this.auth.currentUser(userId) : null;
    if (!user) throw new UnauthenticatedError();
    res.json(toUserResponse(user));
  };

  private setSessionCookies(res: Response, session: IssuedSession): void {
    res.cookie(ACCESS_COOKIE, session.accessToken, {
      ...accessCookieOptions(this.cookieSecure),
      expires: session.accessExpiresAt,
    });
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...refreshCookieOptions(this.cookieSecure),
      expires: session.refreshExpiresAt,
    });
  }

  private clearSessionCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, accessCookieOptions(this.cookieSecure));
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions(this.cookieSecure));
  }
}
