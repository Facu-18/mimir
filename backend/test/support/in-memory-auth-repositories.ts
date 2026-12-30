import { randomUUID } from 'node:crypto';
import type { NewSession, Session, SessionRepository } from '../../src/modules/auth/domain/session.js';
import { EmailTakenError } from '../../src/shared/domain/errors.js';
import type {
  NewUser,
  User,
  UserCredentials,
  UserProfileChanges,
  UserRepository,
} from '../../src/modules/users/domain/user.js';

export class InMemoryUserRepository implements UserRepository {
  private readonly rows = new Map<string, User & { passwordHash: string | null }>();

  /** Test seam: stores a user with a known id and an optional password hash. */
  seed(user: User, passwordHash: string | null = null): User {
    this.rows.set(user.id, { ...user, passwordHash });
    return user;
  }

  async findById(id: string): Promise<User | null> {
    const row = this.rows.get(id);
    return row ? toUser(row) : null;
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.email === email);
    return row ? { user: toUser(row), passwordHash: row.passwordHash } : null;
  }

  async create(user: NewUser): Promise<User> {
    if (await this.findCredentialsByEmail(user.email)) throw new EmailTakenError();
    const row = { id: randomUUID(), ...user };
    this.rows.set(row.id, row);
    return toUser(row);
  }

  async updateByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.email === email);
    if (!row) return null;
    Object.assign(row, changes, { passwordHash });
    return toUser(row);
  }

  passwordHashOf(id: string): string | null | undefined {
    return this.rows.get(id)?.passwordHash;
  }

  count(): number {
    return this.rows.size;
  }
}

function toUser({ id, name, email, timezone }: User): User {
  return { id, name, email, timezone };
}

export class InMemorySessionRepository implements SessionRepository {
  readonly rows = new Map<string, Session & { tokenHash: string }>();

  async create(session: NewSession): Promise<Session> {
    const row = { id: randomUUID(), ...session };
    this.rows.set(row.id, row);
    return { id: row.id, userId: row.userId, expiresAt: row.expiresAt };
  }

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash);
    return row ? { id: row.id, userId: row.userId, expiresAt: row.expiresAt } : null;
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    for (const [id, row] of this.rows) if (row.tokenHash === tokenHash) this.rows.delete(id);
  }

  async deleteById(id: string): Promise<void> {
    this.rows.delete(id);
  }

  async deleteByUser(userId: string): Promise<void> {
    for (const [id, row] of this.rows) if (row.userId === userId) this.rows.delete(id);
  }

  async deleteExpiredForUser(userId: string, now: Date): Promise<void> {
    for (const [id, row] of this.rows) {
      if (row.userId === userId && row.expiresAt.getTime() <= now.getTime()) this.rows.delete(id);
    }
  }
}
