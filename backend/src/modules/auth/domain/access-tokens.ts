export interface IssuedAccessToken {
  token: string;
  expiresAt: Date;
}

/** Short-lived, self-contained access tokens: verifying one needs no database lookup. */
export interface AccessTokens {
  issue(userId: string, now: Date): Promise<IssuedAccessToken>;
  /** The user id the token was issued for, or null when it is missing, invalid, or expired at `now`. */
  verify(token: string | undefined, now: Date): Promise<string | null>;
}
