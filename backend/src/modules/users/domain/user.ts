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
  /** Null for an account that signs in only with Google. */
  passwordHash: string | null;
  /** Null for a sign-up that still has to confirm its email. */
  emailVerifiedAt: Date | null;
  /** The Google account id (the `sub` Google reports for the account) of an account created through Google sign-in. */
  googleId?: string | null;
}

export interface UserProfileChanges {
  name?: string;
  timezone?: string;
}

export interface UserUpdate extends UserProfileChanges {
  emailVerifiedAt?: Date;
}

export interface LinkGoogleOptions {
  /**
   * Drops the password hash when the account is still unverified, checked in the same write: whoever
   * set that password never proved they own the inbox.
   */
  clearPasswordIfUnverified: boolean;
}

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  /** The user linked to this Google account id, or null. */
  findByGoogleId(googleId: string): Promise<User | null>;
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  /** Throws EmailTakenError when another user already has this email (or this Google id). */
  create(user: NewUser): Promise<User>;
  /** Sets the password hash, and the given fields, of the user with this email; null when missing. */
  updateByEmail(email: string, passwordHash: string, changes: UserUpdate): Promise<User | null>;
  /**
   * Same as updateByEmail, but only while that user's email is still unverified, checked in the same
   * write; null when the user is missing or already verified.
   */
  updateUnverifiedByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null>;
  /**
   * Links the user to a Google account id and marks the email verified at `at` (keeping an earlier
   * time), in one transaction; null when the user is missing or already linked to a different Google
   * account (then nothing changes). Throws EmailTakenError when another
   * user is already linked to that Google id.
   */
  linkGoogle(id: string, googleId: string, at: Date, options: LinkGoogleOptions): Promise<User | null>;
  /** Marks the email verified at `at`, keeping an earlier verification time; null when missing. */
  markEmailVerified(id: string, at: Date): Promise<User | null>;
}

/** Emails are stored and compared trimmed and lowercased. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
