export const TEST_GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';

export const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

/** What Google's tokeninfo and userinfo endpoints answer for one access token. */
export interface FakeGoogleGrant {
  tokeninfo: Record<string, unknown>;
  userinfo: Record<string, unknown>;
  tokeninfoStatus?: number;
  userinfoStatus?: number;
}

export interface FakeGoogle {
  /** Stands in for the global `fetch`, answering only Google's tokeninfo and userinfo endpoints. */
  fetch: typeof fetch;
  /** Every request made, in order. */
  calls: Array<{ url: string; headers: Record<string, string> }>;
  /**
   * Issues an access token for this client, valid for an hour. `tokeninfo` and `userinfo` override
   * the defaults (`undefined` removes a field).
   */
  issue(overrides?: {
    tokeninfo?: Record<string, unknown>;
    userinfo?: Record<string, unknown>;
    tokeninfoStatus?: number;
    userinfoStatus?: number;
  }): string;
}

function withoutUndefined(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A local Google, so tests never call Google's real endpoints. Unknown tokens get Google's 400. */
export function createFakeGoogle(): FakeGoogle {
  const grants = new Map<string, FakeGoogleGrant>();
  const calls: FakeGoogle['calls'] = [];
  let issued = 0;

  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: url.href, headers });
    if (`${url.origin}${url.pathname}` === GOOGLE_TOKENINFO_URL) {
      const grant = grants.get(url.searchParams.get('access_token') ?? '');
      if (!grant) return json(400, { error: 'invalid_token' });
      return json(grant.tokeninfoStatus ?? 200, grant.tokeninfo);
    }
    if (url.href === GOOGLE_USERINFO_URL) {
      const bearer = headers.authorization?.replace(/^Bearer /, '') ?? '';
      const grant = grants.get(bearer);
      if (!grant) return json(401, { error: 'invalid_token' });
      return json(grant.userinfoStatus ?? 200, grant.userinfo);
    }
    return json(404, {});
  }) as typeof fetch;

  return {
    fetch: fakeFetch,
    calls,
    issue(overrides = {}) {
      issued += 1;
      const token = `ya29.test-access-token-${issued}`;
      const sub = '110000000000000000001';
      grants.set(token, {
        tokeninfo: withoutUndefined({
          aud: TEST_GOOGLE_CLIENT_ID,
          azp: TEST_GOOGLE_CLIENT_ID,
          sub,
          scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
          expires_in: '3599',
          email: 'google@mimir.dev',
          email_verified: 'true',
          ...overrides.tokeninfo,
        }),
        userinfo: withoutUndefined({
          sub,
          email: 'google@mimir.dev',
          email_verified: true,
          name: 'Google User',
          ...overrides.userinfo,
        }),
        ...(overrides.tokeninfoStatus === undefined ? {} : { tokeninfoStatus: overrides.tokeninfoStatus }),
        ...(overrides.userinfoStatus === undefined ? {} : { userinfoStatus: overrides.userinfoStatus }),
      });
      return token;
    },
  };
}
