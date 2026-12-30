/** A refresh token row. The table keeps its historical name, `sessions`. */
export interface Session {
  id: string;
  userId: string;
  /** Every rotation of one login shares this id. */
  familyId: string;
  /** The family's absolute expiry: rotations copy it, so they never extend a login. */
  expiresAt: Date;
  /** Set when the token was exchanged for its successor; a used token is never valid again. */
  usedAt: Date | null;
}

export interface NewSession {
  userId: string;
  familyId: string;
  /** SHA-256 hex of the cookie token; the token itself is never stored. */
  tokenHash: string;
  expiresAt: Date;
}

export type RotateResult =
  /** The presented token is now used and `session` is its successor. */
  | { status: 'rotated'; session: Session }
  /** The presented token was already used: someone replayed it. */
  | { status: 'reused'; familyId: string }
  /** Unknown or expired. */
  | { status: 'invalid' };

export interface SessionRepository {
  create(session: NewSession): Promise<Session>;
  /**
   * Atomically claims the unused, unexpired token with this hash (marking it used at `now`) and
   * stores its successor in the same family with the same expiry.
   */
  rotate(tokenHash: string, successorHash: string, now: Date): Promise<RotateResult>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  /** Signs one login out: every token of the family. */
  deleteFamily(familyId: string): Promise<void>;
  /** Signs the user out everywhere, for example after a password change. */
  deleteByUser(userId: string): Promise<void>;
  /** Housekeeping: removes the user's tokens that expired at or before `now`. */
  deleteExpiredForUser(userId: string, now: Date): Promise<void>;
}
