import type { ModuleRoute } from '../../app.js';
import type { Authenticate } from '../../shared/http/current-user.js';
import type { UserRepository } from '../users/domain/user.js';
import { type AuthConfig, AuthService } from './application/auth-use-cases.js';
import { LoginRateLimiter } from './application/login-rate-limiter.js';
import type { PasswordHasher } from './domain/password-hasher.js';
import type { SessionRepository } from './domain/session.js';
import { AuthController, sessionTokenOf } from './http/auth.controller.js';
import { createAuthRouter } from './http/auth.routes.js';

/** S4: more than 10 failed logins per email or per IP within 15 minutes are refused. */
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export interface AuthModuleOptions {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  config: AuthConfig & { cookieSecure: boolean };
  limiter?: LoginRateLimiter;
  now?: () => Date;
}

export interface AuthModule {
  /** Public `/auth` routes, mounted before authentication. */
  route: ModuleRoute;
  /** Resolves the user from the session cookie, for the `currentUser` middleware. */
  authenticate: Authenticate;
}

export function createAuthModule(options: AuthModuleOptions): AuthModule {
  const limiter =
    options.limiter ?? new LoginRateLimiter({ maxFailures: LOGIN_MAX_FAILURES, windowMs: LOGIN_WINDOW_MS });
  const service = new AuthService({
    users: options.users,
    sessions: options.sessions,
    hasher: options.hasher,
    limiter,
    config: options.config,
    ...(options.now ? { now: options.now } : {}),
  });
  const controller = new AuthController(service, options.config.cookieSecure);
  return {
    route: { path: '/auth', router: createAuthRouter(controller) },
    authenticate: (req) => service.resolveUserId(sessionTokenOf(req)),
  };
}
