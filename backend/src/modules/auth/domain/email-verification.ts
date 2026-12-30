/** Single-use email verification tokens. Only the SHA-256 of each token is stored. */
export interface EmailVerificationRepository {
  /** Deletes the user's previous tokens and stores this one, so only the newest link works. */
  replaceForUser(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  /**
   * Deletes the token with this hash in one atomic step and returns its user id when it had not
   * expired at `now`; null for an unknown, already used, or expired token.
   */
  claim(tokenHash: string, now: Date): Promise<string | null>;
  /** Deletes every token of the user, so none of their pending links works anymore. */
  deleteForUser(userId: string): Promise<void>;
}
