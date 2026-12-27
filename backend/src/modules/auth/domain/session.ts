export interface Session {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface NewSession {
  userId: string;
  /** SHA-256 hex of the cookie token; the token itself is never stored. */
  tokenHash: string;
  expiresAt: Date;
}

export interface SessionRepository {
  create(session: NewSession): Promise<Session>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  deleteById(id: string): Promise<void>;
  /** Signs the user out everywhere, for example after a password change. */
  deleteByUser(userId: string): Promise<void>;
  /** Housekeeping: removes the user's sessions that expired at or before `now`. */
  deleteExpiredForUser(userId: string, now: Date): Promise<void>;
}
