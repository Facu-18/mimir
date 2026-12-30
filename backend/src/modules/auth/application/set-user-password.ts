import { type User, type UserRepository, type UserUpdate, normalizeEmail } from '../../users/domain/user.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, type PasswordHasher } from '../domain/password-hasher.js';
import type { SessionRepository } from '../domain/session.js';

export interface SetUserPasswordInput {
  email: string;
  password: string;
  /** Used for a new user, and changes an existing one's name only when given. */
  name?: string;
  /** Used for a new user, and changes an existing one's time zone only when given. */
  timezone?: string;
}

export interface SetUserPasswordResult {
  user: User;
  created: boolean;
}

export class InvalidPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPasswordError';
  }
}

/**
 * Creates a user with a password, or sets the password of the user with that email (keeping all
 * their data). Used by the `user:set-password` CLI. The user ends up with a verified email, and every
 * refresh token they had is revoked, so they are signed out everywhere.
 */
export class SetUserPassword {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly defaultTimezone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(input: SetUserPasswordInput): Promise<SetUserPasswordResult> {
    if (input.password.length < MIN_PASSWORD_LENGTH) {
      throw new InvalidPasswordError(`The password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }
    if (input.password.length > MAX_PASSWORD_LENGTH) {
      throw new InvalidPasswordError(`The password must be at most ${MAX_PASSWORD_LENGTH} characters`);
    }
    const email = normalizeEmail(input.email);
    const passwordHash = await this.hasher.hash(input.password);

    const changes: UserUpdate = { emailVerifiedAt: this.now() };
    if (input.name !== undefined) changes.name = input.name;
    if (input.timezone !== undefined) changes.timezone = input.timezone;
    const updated = await this.users.updateByEmail(email, passwordHash, changes);
    if (updated) {
      await this.sessions.deleteByUser(updated.id);
      return { user: updated, created: false };
    }

    const user = await this.users.create({
      email,
      passwordHash,
      name: input.name ?? email,
      timezone: input.timezone ?? this.defaultTimezone,
      emailVerifiedAt: this.now(),
    });
    return { user, created: true };
  }
}
