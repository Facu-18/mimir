import { SignJWT, jwtVerify } from 'jose';
import type { AccessTokens, IssuedAccessToken } from '../domain/access-tokens.js';

export const ACCESS_TOKEN_ISSUER = 'mimir';
export const ACCESS_TOKEN_AUDIENCE = 'mimir-web';
const ALGORITHM = 'HS256';

export interface JoseAccessTokensOptions {
  secret: string;
  ttlMinutes: number;
}

/** HS256 JWTs with `sub`, `iat`, `exp`, `iss: "mimir"`, and `aud: "mimir-web"`. */
export class JoseAccessTokens implements AccessTokens {
  private readonly key: Uint8Array;

  constructor(private readonly options: JoseAccessTokensOptions) {
    this.key = new TextEncoder().encode(options.secret);
  }

  async issue(userId: string, now: Date): Promise<IssuedAccessToken> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = issuedAt + this.options.ttlMinutes * 60;
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  async verify(token: string | undefined, now: Date): Promise<string | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        requiredClaims: ['sub', 'exp', 'iat'],
        currentDate: now,
        clockTolerance: 0,
      });
      return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
    } catch {
      // Malformed, badly signed, wrong issuer or audience, or expired: all mean "not signed in".
      return null;
    }
  }
}
