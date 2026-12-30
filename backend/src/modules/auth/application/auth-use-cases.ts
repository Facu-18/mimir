import { randomUUID } from 'node:crypto';
import {
  EmailNotVerifiedError,
  EmailTakenError,
  InvalidCredentialsError,
  InvalidResetTokenError,
  InvalidVerificationTokenError,
  SignupDisabledError,
  TooManyAttemptsError,
  UnauthenticatedError,
} from '../../../shared/domain/errors.js';
import type { User, UserRepository } from '../../users/domain/user.js';
import type { AccessTokens } from '../domain/access-tokens.js';
import type { EmailVerificationRepository } from '../domain/email-verification.js';
import type { MailMessage, Mailer } from '../domain/mailer.js';
import type { PasswordResetRepository } from '../domain/password-reset.js';
import type { PasswordHasher } from '../domain/password-hasher.js';
import type { SessionRepository } from '../domain/session.js';
import type { LoginRateLimiter } from './login-rate-limiter.js';
import { buildPasswordResetEmail } from './password-reset-email.js';
import { generateSessionToken, hashSessionToken } from './session-token.js';
import { buildVerificationEmail } from './verification-email.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const VERIFICATION_TOKEN_TTL_MS = DAY_MS;
export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export interface AuthConfig {
  signupEnabled: boolean;
  /** Absolute lifetime of one login: its refresh token family expires this long after sign-in. */
  sessionTtlDays: number;
  /** Time zone for accounts created through sign-up without one. */
  defaultTimezone: string;
  /** The web origin that serves `/verify-email` and `/reset-password`. */
  appUrl: string;
}

export interface AuthDependencies {
  users: UserRepository;
  sessions: SessionRepository;
  verifications: EmailVerificationRepository;
  passwordResets: PasswordResetRepository;
  hasher: PasswordHasher;
  accessTokens: AccessTokens;
  mailer: Mailer;
  /** Failed logins per email and per IP. */
  limiter: LoginRateLimiter;
  /** Verification and password reset emails sent per email address, each under its own key. */
  verificationEmailLimiter: LoginRateLimiter;
  config: AuthConfig;
  logger?: Pick<Console, 'error'>;
  now?: () => Date;
}

/** A signed-in browser: the raw tokens go only into cookies. */
export interface IssuedSession {
  user: User;
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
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
  /** Already trimmed and lowercased. */
  email: string;
  password: string;
  timezone?: string;
}

/**
 * Login, sign-up, email verification, refresh-token rotation, logout, and access-token checks.
 * Every failure is a DomainError the HTTP layer maps.
 */
export class AuthService {
  private readonly now: () => Date;
  private readonly logger: Pick<Console, 'error'>;
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly deps: AuthDependencies) {
    this.now = deps.now ?? (() => new Date());
    this.logger = deps.logger ?? console;
  }

  get signupEnabled(): boolean {
    return this.deps.config.signupEnabled;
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
    // Only someone who knows the password learns that the account is unverified.
    if (!credentials.user.emailVerified) throw new EmailNotVerifiedError();
    await this.deps.sessions.deleteExpiredForUser(credentials.user.id, this.now());
    return this.startSession(credentials.user);
  }

  assertSignupEnabled(): void {
    if (!this.deps.config.signupEnabled) throw new SignupDisabledError();
  }

  /**
   * Creates an unverified user and emails them a verification link; no session is issued. Signing
   * up again with the email of an account that is still unverified updates that account instead.
   */
  async signup(input: SignupInput): Promise<User> {
    this.assertSignupEnabled();
    const existing = await this.deps.users.findCredentialsByEmail(input.email);
    // A verified account, or one without a password (created before sign-up existed, set up only
    // through the CLI), is never taken over by a sign-up.
    if (existing && (existing.user.emailVerified || !existing.passwordHash)) throw new EmailTakenError();

    if (existing) {
      // An unverified account keeps the password it was created with: a second sign-up only sends
      // a new link, so nobody can replace the password of an inbox they do not own before it is
      // verified. The answer is the same 201 either way.
      await this.sendVerificationEmail(existing.user);
      return existing.user;
    }

    const user = await this.deps.users.create({
      name: input.name,
      email: input.email,
      timezone: input.timezone ?? this.deps.config.defaultTimezone,
      passwordHash: await this.deps.hasher.hash(input.password),
      emailVerifiedAt: null,
    });
    await this.sendVerificationEmail(user);
    return user;
  }

  /** Consumes the token, marks the email verified, and signs the user in. */
  async verifyEmail(token: string): Promise<IssuedSession> {
    const now = this.now();
    const userId = await this.deps.verifications.claim(hashSessionToken(token), now);
    if (!userId) throw new InvalidVerificationTokenError();
    const user = await this.deps.users.markEmailVerified(userId, now);
    if (!user) throw new InvalidVerificationTokenError();
    return this.startSession(user);
  }

  /**
   * Sends a new link to an existing, unverified account with a password. The caller answers the
   * same whatever happens here, so it never reveals whether the account exists.
   */
  async resendVerification(email: string): Promise<void> {
    const credentials = await this.deps.users.findCredentialsByEmail(email);
    if (!credentials?.passwordHash || credentials.user.emailVerified) return;
    await this.sendVerificationEmail(credentials.user);
  }

  /**
   * Emails a password reset link to the account with this email, if there is one. The caller
   * answers the same whatever happens here, so it never reveals whether the account exists.
   */
  async requestPasswordReset(email: string): Promise<void> {
    const credentials = await this.deps.users.findCredentialsByEmail(email);
    if (!credentials) return;
    const { user } = credentials;
    await this.sendSingleUseLink({
      // Its own key in the shared limiter, so reset and verification emails have separate budgets.
      limiterKey: `reset:email:${user.email}`,
      tokens: this.deps.passwordResets,
      userId: user.id,
      ttlMs: PASSWORD_RESET_TOKEN_TTL_MS,
      build: (token) => buildPasswordResetEmail({ to: user.email, name: user.name, appUrl: this.deps.config.appUrl, token }),
      failureMessage: 'Could not send the password reset email',
    });
  }

  /**
   * Consumes the reset token, sets the new password, marks the email verified (the link proves
   * the inbox), signs the user out of every device and drops their other reset links, then signs
   * them in. The password must already satisfy the password rule.
   */
  async resetPassword(token: string, password: string): Promise<IssuedSession> {
    const now = this.now();
    const userId = await this.deps.passwordResets.claim(hashSessionToken(token), now);
    if (!userId) throw new InvalidResetTokenError();
    const user = await this.deps.users.findById(userId);
    if (!user) throw new InvalidResetTokenError();

    const passwordHash = await this.deps.hasher.hash(password);
    await this.deps.users.updateByEmail(user.email, passwordHash, {});
    const verified = (await this.deps.users.markEmailVerified(user.id, now)) ?? user;
    await this.deps.sessions.deleteByUser(user.id);
    await this.deps.passwordResets.deleteForUser(user.id);
    return this.startSession(verified);
  }

  /**
   * Exchanges a refresh token for a new access token and its successor. A token presented twice
   * means it leaked: the whole family is deleted, so neither copy works again.
   */
  async refresh(refreshToken: string | undefined): Promise<IssuedSession> {
    if (!refreshToken) throw new UnauthenticatedError();
    const now = this.now();
    const successor = generateSessionToken();
    const result = await this.deps.sessions.rotate(hashSessionToken(refreshToken), hashSessionToken(successor), now);
    if (result.status === 'reused') {
      await this.deps.sessions.deleteFamily(result.familyId);
      throw new UnauthenticatedError();
    }
    if (result.status === 'invalid') throw new UnauthenticatedError();

    const user = await this.deps.users.findById(result.session.userId);
    if (!user) throw new UnauthenticatedError();
    const access = await this.deps.accessTokens.issue(user.id, now);
    return {
      user,
      accessToken: access.token,
      accessExpiresAt: access.expiresAt,
      refreshToken: successor,
      refreshExpiresAt: result.session.expiresAt,
    };
  }

  /** Deletes the refresh token family behind this token, if any. Logging out twice is not an error. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const session = await this.deps.sessions.findByTokenHash(hashSessionToken(refreshToken));
    if (session) await this.deps.sessions.deleteFamily(session.familyId);
  }

  /** The user id of a valid access token, or null. Checks only the signed token, never the database. */
  authenticate(accessToken: string | undefined): Promise<string | null> {
    return this.deps.accessTokens.verify(accessToken, this.now());
  }

  async currentUser(userId: string): Promise<User | null> {
    return this.deps.users.findById(userId);
  }

  private async startSession(user: User): Promise<IssuedSession> {
    const now = this.now();
    const refreshToken = generateSessionToken();
    const refreshExpiresAt = new Date(now.getTime() + this.deps.config.sessionTtlDays * DAY_MS);
    await this.deps.sessions.create({
      userId: user.id,
      familyId: randomUUID(),
      tokenHash: hashSessionToken(refreshToken),
      expiresAt: refreshExpiresAt,
    });
    const access = await this.deps.accessTokens.issue(user.id, now);
    return { user, accessToken: access.token, accessExpiresAt: access.expiresAt, refreshToken, refreshExpiresAt };
  }

  /**
   * Replaces the user's verification link and emails it, at most a few times per address per
   * window. A failed send is logged, not thrown: the account stays and the user can ask again.
   */
  private async sendVerificationEmail(user: User): Promise<void> {
    await this.sendSingleUseLink({
      limiterKey: `email:${user.email}`,
      tokens: this.deps.verifications,
      userId: user.id,
      ttlMs: VERIFICATION_TOKEN_TTL_MS,
      build: (token) => buildVerificationEmail({ to: user.email, name: user.name, appUrl: this.deps.config.appUrl, token }),
      failureMessage: 'Could not send the verification email',
    });
  }

  /**
   * Replaces the user's link of one kind with a fresh token and emails it, unless this limiter key
   * is over its budget. Only the token's hash is stored. A failed send is logged, not thrown.
   */
  private async sendSingleUseLink(link: {
    limiterKey: string;
    tokens: Pick<EmailVerificationRepository, 'replaceForUser'>;
    userId: string;
    ttlMs: number;
    build: (token: string) => MailMessage;
    failureMessage: string;
  }): Promise<void> {
    const limiter = this.deps.verificationEmailLimiter;
    if (limiter.retryAfterMs([link.limiterKey]) > 0) return;
    // Counted before any await, so parallel requests cannot all pass the check above.
    limiter.recordFailure([link.limiterKey]);

    const token = generateSessionToken();
    await link.tokens.replaceForUser(link.userId, hashSessionToken(token), new Date(this.now().getTime() + link.ttlMs));
    try {
      await this.deps.mailer.send(link.build(token));
    } catch (error) {
      this.logger.error(link.failureMessage, error);
    }
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash(generateSessionToken());
    return this.dummyHash;
  }
}
