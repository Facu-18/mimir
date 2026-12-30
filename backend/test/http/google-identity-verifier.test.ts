import { SignJWT, UnsecuredJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { JoseGoogleIdentityVerifier } from '../../src/modules/auth/infrastructure/jose-google-identity-verifier.js';
import { type GoogleTokenSigner, TEST_GOOGLE_CLIENT_ID, createGoogleTokenSigner } from '../support/google-tokens.js';

const NOW = new Date('2026-12-01T12:00:00Z');

describe('JoseGoogleIdentityVerifier', () => {
  let signer: GoogleTokenSigner;
  let verifier: JoseGoogleIdentityVerifier;

  beforeAll(async () => {
    signer = await createGoogleTokenSigner();
    verifier = new JoseGoogleIdentityVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, keySet: signer.keySet });
  });

  it('returns the sub, email, and name of a valid token from either Google issuer', async () => {
    const https = await signer.sign(NOW);
    const bare = await signer.sign(NOW, { iss: 'accounts.google.com' });

    for (const token of [https, bare]) {
      expect(await verifier.verify(token, NOW)).toEqual({
        sub: '110000000000000000001',
        email: 'google@mimir.dev',
        name: 'Google User',
      });
    }
  });

  it('returns a null name when the token has none or an empty one', async () => {
    expect((await verifier.verify(await signer.sign(NOW, { name: undefined }), NOW))?.name).toBeNull();
    expect((await verifier.verify(await signer.sign(NOW, { name: '  ' }), NOW))?.name).toBeNull();
  });

  it('rejects a token for another client, from another issuer, or expired', async () => {
    const otherAudience = await signer.sign(NOW, { aud: 'other.apps.googleusercontent.com' });
    const otherIssuer = await signer.sign(NOW, { iss: 'https://evil.example.com' });
    const expired = await signer.sign(new Date(NOW.getTime() - 2 * 60 * 60 * 1000));

    expect(await verifier.verify(otherAudience, NOW)).toBeNull();
    expect(await verifier.verify(otherIssuer, NOW)).toBeNull();
    expect(await verifier.verify(expired, NOW)).toBeNull();
  });

  it('rejects a token whose email is not verified, missing, or has no sub', async () => {
    expect(await verifier.verify(await signer.sign(NOW, { email_verified: false }), NOW)).toBeNull();
    expect(await verifier.verify(await signer.sign(NOW, { email_verified: 'true' }), NOW)).toBeNull();
    expect(await verifier.verify(await signer.sign(NOW, { email: undefined }), NOW)).toBeNull();
    expect(await verifier.verify(await signer.sign(NOW, { sub: undefined }), NOW)).toBeNull();
  });

  it('rejects a token signed with another key, and garbage', async () => {
    const stranger = await createGoogleTokenSigner();

    expect(await verifier.verify(await stranger.sign(NOW), NOW)).toBeNull();
    expect(await verifier.verify('not-a-jwt', NOW)).toBeNull();
  });

  it('rejects an audience list, even one that includes this client', async () => {
    const listed = await signer.sign(NOW, { aud: [TEST_GOOGLE_CLIENT_ID, 'other.apps.googleusercontent.com'] });

    expect(await verifier.verify(listed, NOW)).toBeNull();
  });

  it('rejects unsigned and HMAC-signed tokens with otherwise valid claims', async () => {
    const iat = Math.floor(NOW.getTime() / 1000);
    const claims = { iss: 'https://accounts.google.com', aud: TEST_GOOGLE_CLIENT_ID, sub: 's', email: 'g@mimir.dev', email_verified: true, iat, exp: iat + 3600 };
    const unsigned = new UnsecuredJWT(claims).encode();
    const hmac = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode('a-secret-that-is-long-enough-for-hs256'));

    expect(await verifier.verify(unsigned, NOW)).toBeNull();
    expect(await verifier.verify(hmac, NOW)).toBeNull();
  });

  it('answers null, not an error, when the Google keys cannot be fetched', async () => {
    const offline = new JoseGoogleIdentityVerifier({
      clientId: TEST_GOOGLE_CLIENT_ID,
      keySet: async () => {
        throw new Error('JWKS unreachable');
      },
    });

    expect(await offline.verify(await signer.sign(NOW), NOW)).toBeNull();
  });
});
