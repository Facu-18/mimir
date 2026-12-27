export interface User {
  id: string;
  name: string;
  email: string;
  timezone: string;
}

/** A user plus their stored password hash; a null hash means the user cannot log in. */
export interface UserCredentials {
  user: User;
  passwordHash: string | null;
}

export interface NewUser {
  name: string;
  /** Already trimmed and lowercased. */
  email: string;
  timezone: string;
  passwordHash: string;
}

export interface UserProfileChanges {
  name?: string;
  timezone?: string;
}

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  /** Throws EmailTakenError when another user already has this email. */
  create(user: NewUser): Promise<User>;
  /** Sets the password hash, and the given profile fields, of the user with this email; null when missing. */
  updateByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null>;
}

/** Emails are stored and compared trimmed and lowercased. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
