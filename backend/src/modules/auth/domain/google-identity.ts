/** The account a verified Google access token speaks for. */
export interface GoogleIdentity {
  /** Google's stable account id (`sub`). */
  sub: string;
  /** As Google sent it; Google has verified it (`email_verified` was true). */
  email: string;
  /** The account's display name, or null when Google has none. */
  name: string | null;
}

/** Checks a Google OAuth access token (from the Google Identity Services token client) issued for this app. */
export interface GoogleIdentityVerifier {
  /**
   * The identity the token speaks for, or null when Google does not confirm it, it was issued for
   * another client, it has expired, its email is not verified, or Google cannot be reached. `now`
   * is the request time; a verifier that asks Google for the expiry may ignore it.
   */
  verify(accessToken: string, now: Date): Promise<GoogleIdentity | null>;
}
