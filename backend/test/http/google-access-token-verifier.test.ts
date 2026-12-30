import { describe, expect, it, vi } from 'vitest';
import { GoogleAccessTokenVerifier } from '../../src/modules/auth/infrastructure/google-access-token-verifier.js';
import {
  GOOGLE_TOKENINFO_URL,
  GOOGLE_USERINFO_URL,
  TEST_GOOGLE_CLIENT_ID,
  createFakeGoogle,
} from '../support/fake-google.js';

const NOW = new Date('2026-12-30T12:00:00Z');

function setup() {
  const google = createFakeGoogle();
  const verifier = new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: google.fetch });
  return { google, verifier };
}

describe('GoogleAccessTokenVerifier', () => {
  it('returns the identity of a valid token, asking tokeninfo then userinfo with the token', async () => {
    const { google, verifier } = setup();
    const token = google.issue({ userinfo: { email: 'Ana@Gmail.com', name: '  Ana Pérez  ' } });

    const identity = await verifier.verify(token, NOW);

    expect(identity).toEqual({ sub: '110000000000000000001', email: 'Ana@Gmail.com', name: 'Ana Pérez' });
    expect(google.calls).toEqual([
      { url: `${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(token)}`, headers: expect.any(Object) },
      { url: GOOGLE_USERINFO_URL, headers: expect.objectContaining({ authorization: `Bearer ${token}` }) },
    ]);
    expect(google.calls[0]?.headers.authorization).toBeUndefined();
  });

  it('encodes the token in the tokeninfo query', async () => {
    const calls: string[] = [];
    const fetchSpy = (async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response('{}', { status: 400 });
    }) as typeof fetch;
    const verifier = new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: fetchSpy });

    expect(await verifier.verify('a&b=c d', NOW)).toBeNull();
    expect(calls).toEqual([`${GOOGLE_TOKENINFO_URL}?access_token=a%26b%3Dc%20d`]);
  });

  it('rejects a token issued for another client, even when azp matches', async () => {
    const { google, verifier } = setup();
    const token = google.issue({ tokeninfo: { aud: 'someone-else.apps.googleusercontent.com' } });

    expect(await verifier.verify(token, NOW)).toBeNull();
    expect(google.calls).toHaveLength(1);
  });

  it('uses azp when tokeninfo has no aud', async () => {
    const { google, verifier } = setup();
    const ours = google.issue({ tokeninfo: { aud: undefined } });
    const theirs = google.issue({ tokeninfo: { aud: undefined, azp: 'someone-else.apps.googleusercontent.com' } });

    expect(await verifier.verify(ours, NOW)).toMatchObject({ sub: '110000000000000000001' });
    expect(await verifier.verify(theirs, NOW)).toBeNull();
  });

  it('rejects a token with no positive expires_in', async () => {
    const { google, verifier } = setup();
    for (const expiresIn of ['0', 0, '-5', 'soon', undefined]) {
      const token = google.issue({ tokeninfo: { expires_in: expiresIn } });
      expect(await verifier.verify(token, NOW)).toBeNull();
    }
  });

  it('rejects when tokeninfo answers non-2xx', async () => {
    const { google, verifier } = setup();
    const token = google.issue({ tokeninfoStatus: 400 });

    expect(await verifier.verify(token, NOW)).toBeNull();
    expect(await verifier.verify('unknown-token', NOW)).toBeNull();
  });

  it('rejects when userinfo answers non-2xx', async () => {
    const { google, verifier } = setup();
    const token = google.issue({ userinfoStatus: 401 });

    expect(await verifier.verify(token, NOW)).toBeNull();
  });

  it('rejects an unverified email, as false or "false"', async () => {
    const { google, verifier } = setup();
    for (const verified of [false, 'false', undefined]) {
      const token = google.issue({ userinfo: { email_verified: verified } });
      expect(await verifier.verify(token, NOW)).toBeNull();
    }
  });

  it('accepts email_verified as the string "true"', async () => {
    const { google, verifier } = setup();
    const token = google.issue({ userinfo: { email_verified: 'true' } });

    expect(await verifier.verify(token, NOW)).toMatchObject({ email: 'google@mimir.dev' });
  });

  it('rejects a userinfo sub that differs from the tokeninfo sub, and accepts tokeninfo without one', async () => {
    const { google, verifier } = setup();
    const mismatch = google.issue({ userinfo: { sub: '110000000000000000999' } });
    const noTokeninfoSub = google.issue({ tokeninfo: { sub: undefined } });

    expect(await verifier.verify(mismatch, NOW)).toBeNull();
    expect(await verifier.verify(noTokeninfoSub, NOW)).toMatchObject({ sub: '110000000000000000001' });
  });

  it('rejects a missing sub, or a missing or blank email', async () => {
    const { google, verifier } = setup();
    const cases = [
      google.issue({ tokeninfo: { sub: undefined }, userinfo: { sub: undefined } }),
      google.issue({ userinfo: { email: undefined } }),
      google.issue({ userinfo: { email: '   ' } }),
    ];
    for (const token of cases) expect(await verifier.verify(token, NOW)).toBeNull();
  });

  it('treats a blank or missing name as null', async () => {
    const { google, verifier } = setup();
    const blank = google.issue({ userinfo: { name: '  ' } });
    const missing = google.issue({ userinfo: { name: undefined } });

    expect(await verifier.verify(blank, NOW)).toMatchObject({ name: null });
    expect(await verifier.verify(missing, NOW)).toMatchObject({ name: null });
  });

  it('rejects a reply that is not JSON', async () => {
    const fetchHtml = (async () => new Response('<html>', { status: 200 })) as typeof fetch;
    const verifier = new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: fetchHtml });

    expect(await verifier.verify('token', NOW)).toBeNull();
  });

  it('returns null on a network error or a timeout, passing an abort signal', async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    const failing = (async (_input: string | URL | Request, init?: RequestInit) => {
      signals.push(init?.signal);
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    const timingOut = (async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }) as typeof fetch;

    for (const fetchImpl of [failing, timingOut]) {
      const verifier = new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: fetchImpl });
      expect(await verifier.verify('token', NOW)).toBeNull();
    }
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  it('never logs the token nor puts it in an error', async () => {
    const secret = 'ya29.super-secret-token';
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
    try {
      const failing = (async () => {
        throw new TypeError(`fetch failed for ${secret}`);
      }) as typeof fetch;
      const verifier = new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: failing });

      await expect(verifier.verify(secret, NOW)).resolves.toBeNull();
      for (const spy of spies) {
        for (const args of spy.mock.calls) expect(JSON.stringify(args)).not.toContain(secret);
      }
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
