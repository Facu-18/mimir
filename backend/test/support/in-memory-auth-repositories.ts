import { randomUUID } from 'node:crypto';
import type { EmailVerificationRepository } from '../../src/modules/auth/domain/email-verification.js';
import type { PasswordResetRepository } from '../../src/modules/auth/domain/password-reset.js';
import type { NewSession, RotateResult, Session, SessionRepository } from '../../src/modules/auth/domain/session.js';
import { EmailTakenError } from '../../src/shared/domain/errors.js';
import type {
  LinkGoogleOptions,
  NewUser,
  User,
  UserCredentials,
  UserProfileChanges,
  UserRepository,
  UserUpdate,
} from '../../src/modules/users/domain/user.js';

interface UserRow {
  id: string;
  name: string;
  email: string;
  timezone: string;
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  googleId: string | null;
}

/** A user to seed; verified unless `emailVerified` is false. */
export type SeedUser = Omit<User, 'emailVerified'> & { emailVerified?: boolean; googleId?: string | null };

export class InMemoryUserRepository implements UserRepository {
  private readonly rows = new Map<string, UserRow>();

  /** Test seam: stores a user with a known id and an optional password hash. */
  seed({ emailVerified = true, googleId = null, ...user }: SeedUser, passwordHash: string | null = null): User {
    const row = {
      ...user,
      passwordHash,
      googleId,
      emailVerifiedAt: emailVerified ? new Date('2026-11-01T00:00:00Z') : null,
    };
    this.rows.set(user.id, row);
    return toUser(row);
  }

  async findById(id: string): Promise<User | null> {
    const row = this.rows.get(id);
    return row ? toUser(row) : null;
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const row = this.byEmail(email);
    return row ? { user: toUser(row), passwordHash: row.passwordHash } : null;
  }

  async findByGoogleId(googleId: string): Promise<User | null> {
    const row = this.byGoogleId(googleId);
    return row ? toUser(row) : null;
  }

  async create({ googleId = null, ...user }: NewUser): Promise<User> {
    if (this.byEmail(user.email) || (googleId !== null && this.byGoogleId(googleId))) throw new EmailTakenError();
    const row = { id: randomUUID(), ...user, googleId };
    this.rows.set(row.id, row);
    return toUser(row);
  }

  async updateByEmail(email: string, passwordHash: string, changes: UserUpdate): Promise<User | null> {
    const row = this.byEmail(email);
    if (!row) return null;
    Object.assign(row, changes, { passwordHash });
    return toUser(row);
  }

  async updateUnverifiedByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null> {
    const row = this.byEmail(email);
    if (!row || row.emailVerifiedAt !== null) return null;
    Object.assign(row, changes, { passwordHash });
    return toUser(row);
  }

  async linkGoogle(id: string, googleId: string, at: Date, options: LinkGoogleOptions): Promise<User | null> {
    const row = this.rows.get(id);
    if (!row) return null;
    const owner = this.byGoogleId(googleId);
    if (owner && owner !== row) throw new EmailTakenError();
    if (row.googleId && row.googleId !== googleId) return null;
    if (options.clearPasswordIfUnverified && row.emailVerifiedAt === null) row.passwordHash = null;
    row.googleId = googleId;
    row.emailVerifiedAt ??= at;
    return toUser(row);
  }

  async markEmailVerified(id: string, at: Date): Promise<User | null> {
    const row = this.rows.get(id);
    if (!row) return null;
    row.emailVerifiedAt ??= at;
    return toUser(row);
  }

  googleIdOf(id: string): string | null | undefined {
    return this.rows.get(id)?.googleId;
  }

  passwordHashOf(id: string): string | null | undefined {
    return this.rows.get(id)?.passwordHash;
  }

  emailVerifiedAtOf(id: string): Date | null | undefined {
    return this.rows.get(id)?.emailVerifiedAt;
  }

  count(): number {
    return this.rows.size;
  }

  private byEmail(email: string): UserRow | undefined {
    return [...this.rows.values()].find((candidate) => candidate.email === email);
  }

  private byGoogleId(googleId: string): UserRow | undefined {
    return [...this.rows.values()].find((candidate) => candidate.googleId === googleId);
  }
}

function toUser({ id, name, email, timezone, emailVerifiedAt }: UserRow): User {
  return { id, name, email, timezone, emailVerified: emailVerifiedAt !== null };
}

type SessionRow = Session & { tokenHash: string };

export class InMemorySessionRepository implements SessionRepository {
  readonly rows = new Map<string, SessionRow>();

  async create(session: NewSession): Promise<Session> {
    const row = { id: randomUUID(), usedAt: null, ...session };
    this.rows.set(row.id, row);
    return toSession(row);
  }

  async rotate(tokenHash: string, successorHash: string, now: Date): Promise<RotateResult> {
    const row = this.byHash(tokenHash);
    if (!row) return { status: 'invalid' };
    if (row.usedAt !== null) return { status: 'reused', familyId: row.familyId };
    if (row.expiresAt.getTime() <= now.getTime()) return { status: 'invalid' };
    row.usedAt = now;
    const successor = await this.create({
      userId: row.userId,
      familyId: row.familyId,
      tokenHash: successorHash,
      expiresAt: row.expiresAt,
    });
    return { status: 'rotated', session: successor };
  }

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const row = this.byHash(tokenHash);
    return row ? toSession(row) : null;
  }

  async deleteFamily(familyId: string): Promise<void> {
    for (const [id, row] of this.rows) if (row.familyId === familyId) this.rows.delete(id);
  }

  async deleteByUser(userId: string): Promise<void> {
    for (const [id, row] of this.rows) if (row.userId === userId) this.rows.delete(id);
  }

  async deleteExpiredForUser(userId: string, now: Date): Promise<void> {
    for (const [id, row] of this.rows) {
      if (row.userId === userId && row.expiresAt.getTime() <= now.getTime()) this.rows.delete(id);
    }
  }

  private byHash(tokenHash: string): SessionRow | undefined {
    return [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash);
  }
}

function toSession({ id, userId, familyId, expiresAt, usedAt }: SessionRow): Session {
  return { id, userId, familyId, expiresAt, usedAt };
}

interface VerificationRow {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

/** Single-use link tokens (verification, password reset): only the newest per user, claimed once. */
class InMemorySingleUseTokens {
  readonly rows: VerificationRow[] = [];

  async replaceForUser(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.removeWhere((row) => row.userId === userId);
    this.rows.push({ userId, tokenHash, expiresAt });
  }

  async claim(tokenHash: string, now: Date): Promise<string | null> {
    const row = this.rows.find((candidate) => candidate.tokenHash === tokenHash);
    if (!row) return null;
    this.removeWhere((candidate) => candidate === row);
    return row.expiresAt.getTime() > now.getTime() ? row.userId : null;
  }

  async deleteForUser(userId: string): Promise<void> {
    this.removeWhere((row) => row.userId === userId);
  }

  protected removeWhere(predicate: (row: VerificationRow) => boolean): void {
    for (let i = this.rows.length - 1; i >= 0; i -= 1) {
      const row = this.rows[i];
      if (row && predicate(row)) this.rows.splice(i, 1);
    }
  }
}

export class InMemoryEmailVerificationRepository extends InMemorySingleUseTokens implements EmailVerificationRepository {}

export class InMemoryPasswordResetRepository extends InMemorySingleUseTokens implements PasswordResetRepository {}
