export interface User {
  id: string;
  name: string;
  email: string;
  timezone: string;
  /** False until the user opens the link in their verification email; unverified users cannot log in. */
  emailVerified: boolean;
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
  /** Null for a sign-up that still has to confirm its email. */
  emailVerifiedAt: Date | null;
}

export interface UserProfileChanges {
  name?: string;
  timezone?: string;
}

export interface UserUpdate extends UserProfileChanges {
  emailVerifiedAt?: Date;
}

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  /** Throws EmailTakenError when another user already has this email. */
  create(user: NewUser): Promise<User>;
  /** Sets the password hash, and the given fields, of the user with this email; null when missing. */
  updateByEmail(email: string, passwordHash: string, changes: UserUpdate): Promise<User | null>;
  /**
   * Same as updateByEmail, but only while that user's email is still unverified, checked in the same
   * write; null when the user is missing or already verified.
   */
  updateUnverifiedByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null>;
  /** Marks the email verified at `at`, keeping an earlier verification time; null when missing. */
  markEmailVerified(id: string, at: Date): Promise<User | null>;
}

/** Emails are stored and compared trimmed and lowercased. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
