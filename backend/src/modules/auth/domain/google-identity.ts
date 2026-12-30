/** The account a verified Google ID token speaks for. */
export interface GoogleIdentity {
  /** Google's stable account id (the token `sub`). */
  sub: string;
  /** As Google sent it; Google has verified it (`email_verified` was true). */
  email: string;
  /** The account's display name, or null when the token carries none. */
  name: string | null;
}

/** Checks a Google Identity Services credential (an ID token) issued for this app. */
export interface GoogleIdentityVerifier {
  /**
   * The identity in the credential, or null when it is malformed, badly signed, issued for another
   * client, expired at `now`, or its email is not verified.
   */
  verify(credential: string, now: Date): Promise<GoogleIdentity | null>;
}
