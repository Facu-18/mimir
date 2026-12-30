import {
  EmailTakenError,
  InvalidCredentialsError,
  SignupDisabledError,
  TooManyAttemptsError,
} from '../../../shared/domain/errors.js';
import type { User, UserRepository } from '../../users/domain/user.js';
import type { PasswordHasher } from '../domain/password-hasher.js';
import type { SessionRepository } from '../domain/session.js';
import type { LoginRateLimiter } from './login-rate-limiter.js';
import { generateSessionToken, hashSessionToken } from './session-token.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuthConfig {
  signupEnabled: boolean;
  sessionTtlDays: number;
  /** Time zone for accounts created through sign-up without one. */
  defaultTimezone: string;
}

export interface AuthDependencies {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  limiter: LoginRateLimiter;
  config: AuthConfig;
  now?: () => Date;
}

/** A new session: the raw token goes only into the cookie. */
export interface IssuedSession {
  user: User;
  token: string;
  expiresAt: Date;
}

export interface LoginInput {
  /** Already trimmed and lowercased. */
  email: string;
  password: string;
  /** Client address for per-IP limiting; undefined when Express cannot tell. */
  ip: string | undefined;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  timezone?: string;
}

/** Login, logout, sign-up, and session lookup. Every failure is a DomainError the HTTP layer maps. */
export class AuthService {
  private readonly now: () => Date;
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly deps: AuthDependencies) {
    this.now = deps.now ?? (() => new Date());
  }

  async login({ email, password, ip }: LoginInput): Promise<IssuedSession> {
    const emailKey = `email:${email}`;
    const keys = ip === undefined ? [emailKey] : [emailKey, `ip:${ip}`];
    const retryAfterMs = this.deps.limiter.retryAfterMs(keys);
    if (retryAfterMs > 0) throw new TooManyAttemptsError(Math.ceil(retryAfterMs / 1000));
    // Count the attempt before any await, so parallel guesses cannot all pass the check above;
    // a successful login takes it back.
    this.deps.limiter.recordFailure(keys);

    const credentials = await this.deps.users.findCredentialsByEmail(email);
    // Unknown emails and users without a password still pay for one scrypt run, so the response
    // time does not reveal which emails have accounts.
    const storedHash = credentials?.passwordHash ?? (await this.getDummyHash());
    const matches = await this.deps.hasher.verify(password, storedHash);
    if (!credentials?.passwordHash || !matches) throw new InvalidCredentialsError();

    this.deps.limiter.forgive(keys);
    this.deps.limiter.reset(emailKey);
    await this.deps.sessions.deleteExpiredForUser(credentials.user.id, this.now());
    return this.issueSession(credentials.user);
  }

  assertSignupEnabled(): void {
    if (!this.deps.config.signupEnabled) throw new SignupDisabledError();
  }

  async signup(input: SignupInput): Promise<IssuedSession> {
    this.assertSignupEnabled();
    if (await this.deps.users.findCredentialsByEmail(input.email)) throw new EmailTakenError();
    const user = await this.deps.users.create({
      name: input.name,
      email: input.email,
      timezone: input.timezone ?? this.deps.config.defaultTimezone,
      passwordHash: await this.deps.hasher.hash(input.password),
    });
    return this.issueSession(user);
  }

  /** Deletes the session behind this token, if any. Logging out twice is not an error. */
  async logout(token: string | undefined): Promise<void> {
    if (token) await this.deps.sessions.deleteByTokenHash(hashSessionToken(token));
  }

  /** The id of the user a token belongs to, or null when the token is missing, unknown, or expired. */
  async resolveUserId(token: string | undefined): Promise<string | null> {
    if (!token) return null;
    const session = await this.deps.sessions.findByTokenHash(hashSessionToken(token));
    if (!session) return null;
    if (session.expiresAt.getTime() <= this.now().getTime()) {
      await this.deps.sessions.deleteById(session.id);
      return null;
    }
    return session.userId;
  }

  async currentUser(userId: string): Promise<User | null> {
    return this.deps.users.findById(userId);
  }

  private async issueSession(user: User): Promise<IssuedSession> {
    const token = generateSessionToken();
    const expiresAt = new Date(this.now().getTime() + this.deps.config.sessionTtlDays * DAY_MS);
    await this.deps.sessions.create({ userId: user.id, tokenHash: hashSessionToken(token), expiresAt });
    return { user, token, expiresAt };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash(generateSessionToken());
    return this.dummyHash;
  }
}
