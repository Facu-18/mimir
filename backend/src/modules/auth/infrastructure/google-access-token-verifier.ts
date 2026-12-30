import type { GoogleIdentity, GoogleIdentityVerifier } from '../domain/google-identity.js';

export const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const REQUEST_TIMEOUT_MS = 5000;

export interface GoogleAccessTokenVerifierOptions {
  /** The OAuth client id the token must be issued for (its `aud`, or `azp` without one). */
  clientId: string;
  /** Defaults to the global `fetch`; tests pass a stand-in. */
  fetch?: typeof fetch;
}

/**
 * Verifies a Google OAuth access token from the Google Identity Services token client by asking
 * Google: tokeninfo proves it was issued for this client and is unexpired (so a token another app
 * obtained cannot be replayed here), and userinfo gives the account, which must have a verified email.
 */
export class GoogleAccessTokenVerifier implements GoogleIdentityVerifier {
  private readonly fetch: typeof fetch;

  constructor(private readonly options: GoogleAccessTokenVerifierOptions) {
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async verify(accessToken: string, _now: Date): Promise<GoogleIdentity | null> {
    try {
      const tokeninfo = await this.getJson(`${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`);
      if (!tokeninfo) return null;
      const audience = tokeninfo.aud ?? tokeninfo.azp;
      if (audience !== this.options.clientId) return null;
      const expiresIn = Number(tokeninfo.expires_in);
      if (tokeninfo.expires_in === undefined || !Number.isFinite(expiresIn) || expiresIn <= 0) return null;

      const userinfo = await this.getJson(GOOGLE_USERINFO_URL, { Authorization: `Bearer ${accessToken}` });
      if (!userinfo) return null;
      const { sub, email, email_verified: emailVerified, name } = userinfo;
      if (typeof sub !== 'string' || sub.length === 0) return null;
      if (tokeninfo.sub !== undefined && tokeninfo.sub !== sub) return null;
      if (emailVerified !== true && emailVerified !== 'true') return null;
      if (typeof email !== 'string' || email.trim().length === 0) return null;
      const displayName = typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
      return { sub, email, name: displayName };
    } catch {
      // Network error, timeout, or a reply that is not JSON. Never rethrow: errors may carry the URL.
      return null;
    }
  }

  /** The JSON object Google answered, or null for a non-2xx status or a body that is not an object. */
  private async getJson(url: string, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
    const response = await this.fetch(url, {
      headers: { Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  }
}
