import express, { type Express } from 'express';
import type { ModuleRoute } from '../../src/app.js';
import { createApp } from '../../src/app.js';
import { LoginRateLimiter } from '../../src/modules/auth/application/login-rate-limiter.js';
import { generateSessionToken, hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { SESSION_COOKIE } from '../../src/modules/auth/http/cookies.js';
import { type AuthModule, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, createAuthModule } from '../../src/modules/auth/index.js';
import { ScryptPasswordHasher } from '../../src/modules/auth/infrastructure/scrypt-password-hasher.js';
import { InMemorySessionRepository, InMemoryUserRepository } from './in-memory-auth-repositories.js';

export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';

export interface TestAuth {
  users: InMemoryUserRepository;
  sessions: InMemorySessionRepository;
  hasher: ScryptPasswordHasher;
  module: AuthModule;
  /** The auth clock, in epoch milliseconds. */
  now(): number;
  /** Moves the auth clock (sessions, rate limit) forward. */
  advance(ms: number): void;
}

export interface TestAuthOptions {
  signupEnabled?: boolean;
  cookieSecure?: boolean;
  sessionTtlDays?: number;
}

/** The real auth module over in-memory repositories, a cheap scrypt cost, and a controllable clock. */
export function createTestAuth(options: TestAuthOptions = {}): TestAuth {
  let now = Date.parse('2026-12-01T12:00:00Z');
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository();
  const hasher = new ScryptPasswordHasher({ N: 1024, r: 8, p: 1 });
  const module = createAuthModule({
    users,
    sessions,
    hasher,
    config: {
      signupEnabled: options.signupEnabled ?? false,
      cookieSecure: options.cookieSecure ?? false,
      sessionTtlDays: options.sessionTtlDays ?? 30,
      defaultTimezone: 'UTC',
    },
    limiter: new LoginRateLimiter({ maxFailures: LOGIN_MAX_FAILURES, windowMs: LOGIN_WINDOW_MS, now: () => now }),
    now: () => new Date(now),
  });
  return {
    users,
    sessions,
    hasher,
    module,
    now: () => now,
    advance: (ms) => {
      now += ms;
    },
  };
}

/**
 * Stores a session for the user (seeding the user when missing) and returns the `Cookie` header
 * that carries it, as a browser would after logging in.
 */
export function sessionCookieFor(auth: TestAuth, userId: string, ttlMs = 24 * 60 * 60 * 1000): string {
  const token = generateSessionToken();
  if (auth.users.passwordHashOf(userId) === undefined) {
    auth.users.seed({ id: userId, name: 'Test user', email: `${userId}@mimir.test`, timezone: 'UTC' });
  }
  const id = `session-${auth.sessions.rows.size + 1}-${token.slice(0, 8)}`;
  auth.sessions.rows.set(id, {
    id,
    userId,
    tokenHash: hashSessionToken(token),
    expiresAt: new Date(auth.now() + ttlMs),
  });
  return `${SESSION_COOKIE}=${token}`;
}

interface TestAppOptions {
  modules?: ModuleRoute[];
  userId?: string;
  checkDatabase?: () => Promise<void>;
  /** Defaults to a fresh one. */
  auth?: TestAuth;
  /**
   * When true (the default), requests without a Cookie header get the user's session cookie, so
   * module tests run through the real session middleware without setting it on every request.
   */
  signedIn?: boolean;
  trustProxy?: boolean | number | string;
}

export function createTestApp(options: TestAppOptions = {}): Express {
  const auth = options.auth ?? createTestAuth();
  const app = createApp({
    corsOrigin: 'http://localhost:3000',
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
  client.use((req, _res, next) => {
    req.headers.cookie ??= cookie;
    next();
  });
  client.use(app);
  return client;
}
