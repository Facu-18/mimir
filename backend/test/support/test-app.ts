import express, { type Express } from 'express';
import type { ModuleRoute } from '../../src/app.js';
import { createApp } from '../../src/app.js';
import type { GoogleIdentityVerifier } from '../../src/modules/auth/domain/google-identity.js';
import { LoginRateLimiter } from '../../src/modules/auth/application/login-rate-limiter.js';
import { ACCESS_COOKIE } from '../../src/modules/auth/http/cookies.js';
import {
  type AuthModule,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  VERIFICATION_EMAIL_MAX_SENDS,
  VERIFICATION_EMAIL_WINDOW_MS,
  createAuthModule,
} from '../../src/modules/auth/index.js';
import { JoseAccessTokens } from '../../src/modules/auth/infrastructure/jose-access-tokens.js';
import { ScryptPasswordHasher } from '../../src/modules/auth/infrastructure/scrypt-password-hasher.js';
import { FakeMailer } from './fake-mailer.js';
import {
  InMemoryEmailVerificationRepository,
  InMemoryPasswordResetRepository,
  InMemorySessionRepository,
  InMemoryUserRepository,
} from './in-memory-auth-repositories.js';

export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';
export const TEST_JWT_SECRET = 'test-only-jwt-secret-with-at-least-32-chars';
export const TEST_APP_URL = 'https://app.mimir.test';

export interface TestAuth {
  users: InMemoryUserRepository;
  sessions: InMemorySessionRepository;
  verifications: InMemoryEmailVerificationRepository;
  passwordResets: InMemoryPasswordResetRepository;
  mailer: FakeMailer;
  hasher: ScryptPasswordHasher;
  module: AuthModule;
  /** Errors the auth module logged, such as a failed verification email. */
  logged: unknown[][];
  /** The auth clock, in epoch milliseconds. */
  now(): number;
  /** Moves the auth clock (tokens, rate limits) forward. */
  advance(ms: number): void;
}

export interface TestAuthOptions {
  signupEnabled?: boolean;
  /** Turns Google sign-in on; pair it with `googleVerifier` so tests never fetch Google's keys. */
  googleClientId?: string | undefined;
  googleVerifier?: GoogleIdentityVerifier | undefined;
  cookieSecure?: boolean;
  sessionTtlDays?: number;
}

/** The real auth module over in-memory repositories, a cheap scrypt cost, and a controllable clock. */
export function createTestAuth(options: TestAuthOptions = {}): TestAuth {
  let now = Date.parse('2026-12-01T12:00:00Z');
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository();
  const verifications = new InMemoryEmailVerificationRepository();
  const passwordResets = new InMemoryPasswordResetRepository();
  const mailer = new FakeMailer();
  const hasher = new ScryptPasswordHasher({ N: 1024, r: 8, p: 1 });
  const logged: unknown[][] = [];
  const module = createAuthModule({
    users,
    sessions,
    verifications,
    passwordResets,
    hasher,
    mailer,
    config: {
      signupEnabled: options.signupEnabled ?? false,
      googleClientId: options.googleClientId ?? null,
      cookieSecure: options.cookieSecure ?? false,
      sessionTtlDays: options.sessionTtlDays ?? 30,
      accessTokenTtlMinutes: 15,
      jwtSecret: TEST_JWT_SECRET,
      appUrl: TEST_APP_URL,
      defaultTimezone: 'UTC',
    },
    limiter: new LoginRateLimiter({ maxFailures: LOGIN_MAX_FAILURES, windowMs: LOGIN_WINDOW_MS, now: () => now }),
    verificationEmailLimiter: new LoginRateLimiter({
      maxFailures: VERIFICATION_EMAIL_MAX_SENDS,
      windowMs: VERIFICATION_EMAIL_WINDOW_MS,
      now: () => now,
    }),
    ...(options.googleVerifier ? { googleVerifier: options.googleVerifier } : {}),
    logger: { error: (...args: unknown[]) => logged.push(args) },
    now: () => new Date(now),
  });
  return {
    users,
    sessions,
    verifications,
    passwordResets,
    mailer,
    hasher,
    module,
    logged,
    now: () => now,
    advance: (ms) => {
      now += ms;
    },
  };
}

/**
 * Signs an access token for the user (seeding the user when missing) at the auth clock's current
 * time and returns the `Cookie` header that carries it, as a browser would after logging in.
 */
export async function sessionCookieFor(auth: TestAuth, userId: string): Promise<string> {
  if (auth.users.passwordHashOf(userId) === undefined) {
    auth.users.seed({ id: userId, name: 'Test user', email: `${userId}@mimir.test`, timezone: 'UTC' });
  }
  const tokens = new JoseAccessTokens({ secret: TEST_JWT_SECRET, ttlMinutes: 15 });
  const { token } = await tokens.issue(userId, new Date(auth.now()));
  return `${ACCESS_COOKIE}=${token}`;
}

interface TestAppOptions {
  modules?: ModuleRoute[];
  userId?: string;
  checkDatabase?: () => Promise<void>;
  /** Defaults to a fresh one. */
  auth?: TestAuth;
  /**
   * When true (the default), requests without a Cookie header get the user's access cookie, so
   * module tests run through the real authentication middleware without setting it on every request.
   */
  signedIn?: boolean;
  trustProxy?: boolean | number | string;
}

export function createTestApp(options: TestAppOptions = {}): Express {
  const auth = options.auth ?? createTestAuth();
  const app = createApp({
    corsOrigin: 'http://localhost:3000, https://overambitious-forsakenly-joann.ngrok-free.dev',
    checkDatabase: options.checkDatabase ?? (async () => {}),
    authenticate: auth.module.authenticate,
    publicModules: [auth.module.route],
    modules: options.modules ?? [],
    ...(options.trustProxy === undefined ? {} : { trustProxy: options.trustProxy }),
    logger: { error: () => {} },
  });
  if (options.signedIn === false) return app;

  const cookie = sessionCookieFor(auth, options.userId ?? TEST_USER_ID);
  const client = express();
  client.use(async (req, _res, next) => {
    req.headers.cookie ??= await cookie;
    next();
  });
  client.use(app);
  return client;
}
