import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { GoogleAccessTokenVerifier } from '../../src/modules/auth/infrastructure/google-access-token-verifier.js';
import { type FakeGoogle, TEST_GOOGLE_CLIENT_ID, createFakeGoogle } from '../support/fake-google.js';
import { type TestAuth, type TestAuthOptions, createTestApp, createTestAuth } from '../support/test-app.js';

const USER_ID = '00000000-0000-4000-8000-0000000000c1';
const GOOGLE_SUB = '110000000000000000001';
const PASSWORD = 'correct horse battery';
const INVALID_GOOGLE = {
  error: { code: 'INVALID_GOOGLE_CREDENTIAL', message: 'The Google sign-in could not be verified' },
};
const INVALID_CREDENTIALS = { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } };

function setCookies(res: request.Response): string[] {
  return (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

function expectSessionCookies(res: request.Response): void {
  const cookies = setCookies(res);
  expect(cookies.some((value) => /^mimir_access=[^;]+;/.test(value) && value.includes('HttpOnly'))).toBe(true);
  expect(cookies.some((value) => /^mimir_refresh=[A-Za-z0-9_-]{43};/.test(value) && value.includes('Path=/api/auth'))).toBe(
    true,
  );
}

/** The `Cookie` request header a browser sends back after this response. */
function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((value) => value.split(';')[0])
    .join('; ');
}

describe('Google sign-in API', () => {
  let fakeGoogle: FakeGoogle;
  let auth: TestAuth;
  let app: ReturnType<typeof createTestApp>;

  function build(options: TestAuthOptions = {}) {
    fakeGoogle = createFakeGoogle();
    auth = createTestAuth({
      googleClientId: TEST_GOOGLE_CLIENT_ID,
      googleVerifier: new GoogleAccessTokenVerifier({ clientId: TEST_GOOGLE_CLIENT_ID, fetch: fakeGoogle.fetch }),
      ...options,
    });
    app = createTestApp({ auth, signedIn: false });
  }

  /** Signs in with an access token whose Google userinfo is overridden by `userinfo`. */
  function google(
    userinfo: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
    tokeninfo: Record<string, unknown> = {},
  ) {
    return request(app)
      .post('/api/auth/google')
      .send({ accessToken: fakeGoogle.issue({ userinfo, tokeninfo }), ...extra });
  }

  function login(email: string, password = PASSWORD) {
    return request(app).post('/api/auth/login').send({ email, password });
  }

  async function seedPasswordUser(email: string, emailVerified: boolean) {
    return auth.users.seed(
      { id: USER_ID, name: 'Me', email, timezone: 'America/Argentina/Buenos_Aires', emailVerified },
      await auth.hasher.hash(PASSWORD),
    );
  }

  beforeEach(() => build());

  describe('GET /api/auth/options', () => {
    it('returns the Google client id when it is configured, and null when it is not', async () => {
      const configured = await request(app).get('/api/auth/options');
      build({ googleClientId: undefined, googleVerifier: undefined });
      const unconfigured = await request(app).get('/api/auth/options');

      expect(configured.status).toBe(200);
      expect(configured.body).toEqual({ signupEnabled: false, googleClientId: TEST_GOOGLE_CLIENT_ID });
      expect(unconfigured.body).toEqual({ signupEnabled: false, googleClientId: null });
    });
  });

  describe('POST /api/auth/google', () => {
    it('answers 404 GOOGLE_SIGN_IN_DISABLED when no Google client id is configured, whatever the body', async () => {
      build({ googleClientId: undefined, googleVerifier: undefined, signupEnabled: true });

      const valid = await google();
      const empty = await request(app).post('/api/auth/google').send({});

      for (const res of [valid, empty]) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual({
          error: { code: 'GOOGLE_SIGN_IN_DISABLED', message: 'Google sign-in is not enabled' },
        });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.users.count()).toBe(0);
    });

    it('rejects a missing, empty, or oversized access token with 400 VALIDATION_ERROR', async () => {
      const missing = await request(app).post('/api/auth/google').send({});
      const empty = await request(app).post('/api/auth/google').send({ accessToken: '' });
      const oversized = await request(app).post('/api/auth/google').send({ accessToken: 'a'.repeat(4097) });

      for (const res of [missing, empty, oversized]) {
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(fakeGoogle.calls).toHaveLength(0);
    });

    it('no longer accepts an ID token credential: 400 VALIDATION_ERROR and no call to Google', async () => {
      const res = await request(app).post('/api/auth/google').send({ credential: 'eyJhbGciOiJSUzI1NiJ9.e30.sig' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(fakeGoogle.calls).toHaveLength(0);
    });

    it('answers 401 INVALID_GOOGLE_CREDENTIAL with no cookies for an access token that does not verify', async () => {
      build({ signupEnabled: true });
      const unknown = await request(app).post('/api/auth/google').send({ accessToken: 'not-a-google-token' });
      const otherClient = await google({}, {}, { aud: 'someone-else.apps.googleusercontent.com' });
      const expired = await google({}, {}, { expires_in: '0' });
      const unverifiedEmail = await google({ email_verified: false });

      for (const res of [unknown, otherClient, expired, unverifiedEmail]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual(INVALID_GOOGLE);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.users.count()).toBe(0);
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('signs in with an access token Google confirms for this client', async () => {
      auth.users.seed({ id: USER_ID, name: 'Linked', email: 'me@mimir.dev', timezone: 'UTC', googleId: GOOGLE_SUB }, null);

      const res = await google();

      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(USER_ID);
      expectSessionCookies(res);
    });

    it('signs in the user already linked to this Google account, even after their Google email changed', async () => {
      auth.users.seed(
        { id: USER_ID, name: 'Linked', email: 'old@mimir.dev', timezone: 'UTC', googleId: GOOGLE_SUB },
        null,
      );

      const res = await google({ email: 'new@gmail.com' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: { id: USER_ID, name: 'Linked', email: 'old@mimir.dev', timezone: 'UTC', emailVerified: true },
      });
      expectSessionCookies(res);
      expect(auth.users.count()).toBe(1);
      const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(res));
      expect(me.body.user.id).toBe(USER_ID);
    });

    it('links a verified password account with the same email, keeping its password', async () => {
      await seedPasswordUser('me@mimir.dev', true);

      const res = await google({ email: 'Me@Mimir.dev' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: {
          id: USER_ID,
          name: 'Me',
          email: 'me@mimir.dev',
          timezone: 'America/Argentina/Buenos_Aires',
          emailVerified: true,
        },
      });
      expectSessionCookies(res);
      expect(auth.users.googleIdOf(USER_ID)).toBe(GOOGLE_SUB);
      expect(auth.users.passwordHashOf(USER_ID)).toMatch(/^scrypt\$/);
      expect((await login('me@mimir.dev')).status).toBe(200);
    });

    it('refuses with 409 EMAIL_TAKEN an email already linked to a different Google account, changing nothing', async () => {
      auth.users.seed(
        { id: USER_ID, name: 'Me', email: 'me@mimir.dev', timezone: 'UTC', emailVerified: false, googleId: 'another-google-account' },
        await auth.hasher.hash(PASSWORD),
      );

      const res = await google({ email: 'me@mimir.dev' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(auth.users.googleIdOf(USER_ID)).toBe('another-google-account');
      expect(auth.users.passwordHashOf(USER_ID)).toMatch(/^scrypt\$/);
    });

    it('links an unverified password account, verifies it, and drops the password, sessions, and pending links', async () => {
      await seedPasswordUser('me@mimir.dev', false);
      await auth.sessions.create({
        userId: USER_ID,
        familyId: '00000000-0000-4000-8000-00000000f001',
        tokenHash: hashSessionToken('squatter-refresh-token'),
        expiresAt: new Date(auth.now() + 24 * 60 * 60 * 1000),
      });
      await auth.verifications.replaceForUser(USER_ID, hashSessionToken('squatter-verify'), new Date(auth.now() + 60_000));
      await auth.passwordResets.replaceForUser(USER_ID, hashSessionToken('squatter-reset'), new Date(auth.now() + 60_000));

      const res = await google({ email: 'me@mimir.dev' });

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: USER_ID, email: 'me@mimir.dev', emailVerified: true });
      expectSessionCookies(res);
      expect(auth.users.googleIdOf(USER_ID)).toBe(GOOGLE_SUB);
      expect(auth.users.passwordHashOf(USER_ID)).toBeNull();
      expect(auth.users.emailVerifiedAtOf(USER_ID)).toEqual(new Date(auth.now()));
      // Only the session just issued remains.
      expect([...auth.sessions.rows.values()].map((row) => row.tokenHash)).not.toContain(
        hashSessionToken('squatter-refresh-token'),
      );
      expect(auth.sessions.rows.size).toBe(1);
      expect(auth.verifications.rows).toEqual([]);
      expect(auth.passwordResets.rows).toEqual([]);

      const oldPassword = await login('me@mimir.dev');
      expect(oldPassword.status).toBe(401);
      expect(oldPassword.body).toEqual(INVALID_CREDENTIALS);
      const oldRefresh = await request(app).post('/api/auth/refresh').set('Cookie', 'mimir_refresh=squatter-refresh-token');
      expect(oldRefresh.status).toBe(401);
      const oldLink = await request(app).post('/api/auth/verify-email').send({ token: 'squatter-verify' });
      expect(oldLink.status).toBe(400);
      expect(oldLink.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
    });

    describe('when SIGNUP_ENABLED is true', () => {
      beforeEach(() => build({ signupEnabled: true }));

      it('creates a verified user without a password, named from the Google profile, in the time zone sent', async () => {
        const res = await google({ email: 'Ana@Gmail.com', name: 'Ana Pérez' }, { timezone: 'Europe/Madrid' });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          user: {
            id: expect.any(String),
            name: 'Ana Pérez',
            email: 'ana@gmail.com',
            timezone: 'Europe/Madrid',
            emailVerified: true,
          },
        });
        expectSessionCookies(res);
        const id = res.body.user.id as string;
        expect(auth.users.passwordHashOf(id)).toBeNull();
        expect(auth.users.googleIdOf(id)).toBe(GOOGLE_SUB);
        expect(auth.mailer.sent).toHaveLength(0);
        expect((await login('ana@gmail.com')).status).toBe(401);
        // Signing in again finds the same account.
        const again = await google({ email: 'ana@gmail.com' });
        expect(again.body.user.id).toBe(id);
        expect(auth.users.count()).toBe(1);
      });

      it('names the user after the email local part when the Google profile has no name, in the default time zone', async () => {
        const res = await google({ email: 'ana.p@gmail.com', name: undefined });

        expect(res.status).toBe(200);
        expect(res.body.user).toMatchObject({ name: 'ana.p', email: 'ana.p@gmail.com', timezone: 'UTC' });
      });

      it('rejects an unknown time zone with 400 and creates nothing', async () => {
        const res = await google({}, { timezone: 'Mars/Olympus' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(auth.users.count()).toBe(0);
      });

      it('answers 409 EMAIL_TAKEN to a password sign-up with the email of a Google-only account', async () => {
        await google({ email: 'ana@gmail.com' });

        const res = await request(app)
          .post('/api/auth/signup')
          .send({ name: 'Other', email: 'ana@gmail.com', password: 'a long password' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_TAKEN');
        expect(auth.users.count()).toBe(1);
      });

      it('lets a Google-only account set a password through the password reset email', async () => {
        await google({ email: 'ana@gmail.com' });

        await request(app).post('/api/auth/forgot-password').send({ email: 'ana@gmail.com' });
        const token = auth.mailer.lastResetTokenFor('ana@gmail.com');
        const reset = await request(app)
          .post('/api/auth/reset-password')
          .send({ token, password: 'a brand new passphrase' });

        expect(reset.status).toBe(200);
        expect((await login('ana@gmail.com', 'a brand new passphrase')).status).toBe(200);
      });
    });

    it('answers 403 SIGNUP_DISABLED for a new email when sign-up is off, and creates nothing', async () => {
      const res = await google({ email: 'stranger@gmail.com' });

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: { code: 'SIGNUP_DISABLED', message: 'Sign-up is disabled' } });
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(auth.users.count()).toBe(0);
      expect(auth.sessions.rows.size).toBe(0);
    });
  });
});
