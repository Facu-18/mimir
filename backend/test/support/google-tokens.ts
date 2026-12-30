import { type JWTPayload, type JWTVerifyGetKey, SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';

export const TEST_GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';

export interface GoogleTokenSigner {
  /** The public keys, as the JWKS Google serves, for the verifier. */
  keySet: JWTVerifyGetKey;
  /**
   * Signs a Google-like ID token issued at `now`, valid for an hour. Claims override the defaults
   * (`undefined` removes one).
   */
  sign(now: Date, claims?: Record<string, unknown>): Promise<string>;
}

/** An RS256 key pair standing in for Google's, so tests never fetch Google's real keys. */
export async function createGoogleTokenSigner(kid = 'test-key'): Promise<GoogleTokenSigner> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' };
  return {
    keySet: createLocalJWKSet({ keys: [jwk] }),
    async sign(now, claims = {}) {
      const iat = Math.floor(now.getTime() / 1000);
      const payload: Record<string, unknown> = {
        iss: 'https://accounts.google.com',
        aud: TEST_GOOGLE_CLIENT_ID,
        sub: '110000000000000000001',
        email: 'google@mimir.dev',
        email_verified: true,
        name: 'Google User',
        iat,
        exp: iat + 3600,
        ...claims,
      };
      for (const [key, value] of Object.entries(payload)) if (value === undefined) delete payload[key];
      return new SignJWT(payload as JWTPayload).setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' }).sign(privateKey);
    },
  };
}
