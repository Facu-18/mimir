import type { ModuleRoute } from '../../app.js';
import type { Authenticate } from '../../shared/http/current-user.js';
import type { UserRepository } from '../users/domain/user.js';
import { type AuthConfig, AuthService } from './application/auth-use-cases.js';
import { LoginRateLimiter } from './application/login-rate-limiter.js';
import type { EmailVerificationRepository } from './domain/email-verification.js';
import type { GoogleIdentityVerifier } from './domain/google-identity.js';
import type { Mailer } from './domain/mailer.js';
import type { PasswordResetRepository } from './domain/password-reset.js';
import type { PasswordHasher } from './domain/password-hasher.js';
import type { SessionRepository } from './domain/session.js';
import { AuthController, accessTokenOf } from './http/auth.controller.js';
import { createAuthRouter } from './http/auth.routes.js';
import { JoseAccessTokens } from './infrastructure/jose-access-tokens.js';
import { GoogleAccessTokenVerifier } from './infrastructure/google-access-token-verifier.js';

/** More than 10 failed logins per email or per IP within 15 minutes are refused. */
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/**
 * At most 3 verification emails (sign-up and resends together) per address within 15 minutes, and
 * separately at most 3 password reset emails: one limiter, keyed apart.
 */
export const VERIFICATION_EMAIL_MAX_SENDS = 3;
export const VERIFICATION_EMAIL_WINDOW_MS = 15 * 60 * 1000;

export interface AuthModuleConfig extends AuthConfig {
  cookieSecure: boolean;
  /** HS256 key for access tokens. */
  jwtSecret: string;
  accessTokenTtlMinutes: number;
}

export interface AuthModuleOptions {
  users: UserRepository;
  sessions: SessionRepository;
  verifications: EmailVerificationRepository;
  passwordResets: PasswordResetRepository;
  hasher: PasswordHasher;
  mailer: Mailer;
  config: AuthModuleConfig;
  /** Defaults to asking Google about the access token when `config.googleClientId` is set; tests pass their own. */
  googleVerifier?: GoogleIdentityVerifier;
  limiter?: LoginRateLimiter;
  verificationEmailLimiter?: LoginRateLimiter;
  logger?: Pick<Console, 'error'>;
  now?: () => Date;
}

export interface AuthModule {
  /** Public `/auth` routes, mounted before authentication. */
  route: ModuleRoute;
  /** Resolves the user from the access token cookie, for the `currentUser` middleware. */
  authenticate: Authenticate;
}

export function createAuthModule(options: AuthModuleOptions): AuthModule {
  const limiter =
    options.limiter ?? new LoginRateLimiter({ maxFailures: LOGIN_MAX_FAILURES, windowMs: LOGIN_WINDOW_MS });
  const verificationEmailLimiter =
    options.verificationEmailLimiter ??
    new LoginRateLimiter({ maxFailures: VERIFICATION_EMAIL_MAX_SENDS, windowMs: VERIFICATION_EMAIL_WINDOW_MS });
  const { googleClientId } = options.config;
  const google =
    options.googleVerifier ?? (googleClientId ? new GoogleAccessTokenVerifier({ clientId: googleClientId }) : undefined);
  const service = new AuthService({
    users: options.users,
    sessions: options.sessions,
    verifications: options.verifications,
    passwordResets: options.passwordResets,
    hasher: options.hasher,
    mailer: options.mailer,
    accessTokens: new JoseAccessTokens({
      secret: options.config.jwtSecret,
      ttlMinutes: options.config.accessTokenTtlMinutes,
    }),
    limiter,
    verificationEmailLimiter,
    ...(google ? { google } : {}),
    config: options.config,
    ...(options.logger ? { logger: options.logger } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const controller = new AuthController(service, options.config.cookieSecure);
  return {
    route: { path: '/auth', router: createAuthRouter(controller) },
    authenticate: (req) => service.authenticate(accessTokenOf(req)),
  };
}
