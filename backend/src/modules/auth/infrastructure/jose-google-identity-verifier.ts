import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from 'jose';
import type { GoogleIdentity, GoogleIdentityVerifier } from '../domain/google-identity.js';

/** Google's signing keys; jose caches them and refetches when a token names an unknown key. */
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
export const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export interface JoseGoogleIdentityVerifierOptions {
  /** The OAuth client id the token must be issued for (its `aud`). */
  clientId: string;
  /** Defaults to Google's remote JWKS; tests pass a local key set. */
  keySet?: JWTVerifyGetKey;
}

/** Verifies Google ID tokens: RS256, Google's issuer, this client as audience, unexpired, verified email. */
export class JoseGoogleIdentityVerifier implements GoogleIdentityVerifier {
  private readonly keySet: JWTVerifyGetKey;

  constructor(private readonly options: JoseGoogleIdentityVerifierOptions) {
    this.keySet = options.keySet ?? createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  }

  async verify(credential: string, now: Date): Promise<GoogleIdentity | null> {
    try {
      const { payload } = await jwtVerify(credential, this.keySet, {
        algorithms: ['RS256'],
        issuer: GOOGLE_ISSUERS,
        audience: this.options.clientId,
        requiredClaims: ['sub', 'exp'],
        currentDate: now,
      });
      // Google issues a single audience; jose would also accept a list that merely includes ours.
      if (payload.aud !== this.options.clientId) return null;
      const { sub, email, email_verified: emailVerified, name } = payload;
      if (typeof sub !== 'string' || sub.length === 0) return null;
      if (emailVerified !== true || typeof email !== 'string' || email.trim().length === 0) return null;
      const displayName = typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
      return { sub, email, name: displayName };
    } catch {
      // Malformed, badly signed, another issuer or client, expired, or Google's keys unreachable.
      return null;
    }
  }
}
