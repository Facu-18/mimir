import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { createProjectsModule } from '../../src/modules/projects/index.js';
import { InMemoryProjectRepository } from '../support/in-memory-project-repository.js';
import {
  TEST_APP_URL,
  TEST_JWT_SECRET,
  type TestAuth,
  createTestApp,
  createTestAuth,
  sessionCookieFor,
} from '../support/test-app.js';

const USER_ID = '00000000-0000-4000-8000-0000000000a1';
const OTHER_ID = '00000000-0000-4000-8000-0000000000a2';
const PASSWORD = 'correct horse battery';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const INVALID = { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } };
const UNAUTHENTICATED = { error: { code: 'UNAUTHENTICATED', message: 'You need to log in' } };
const ME = {
  id: USER_ID,
  name: 'Me',
  email: 'me@mimir.dev',
  timezone: 'America/Argentina/Buenos_Aires',
  emailVerified: true,
};

function setCookies(res: request.Response): string[] {
  return (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

function setCookieOf(res: request.Response, name: 'mimir_access' | 'mimir_refresh'): string {
  const cookie = setCookies(res).find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`no ${name} cookie was set`);
  return cookie;
}

/** The value of a Set-Cookie header. */
function valueOf(setCookie: string): string {
  const pair = setCookie.split(';')[0] ?? '';
  return pair.slice(pair.indexOf('=') + 1);
}

/** The `Cookie` request header a browser sends back after this response. */
function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((value) => value.split(';')[0])
    .join('; ');
}

function expectClearedCookies(res: request.Response): void {
  const access = setCookieOf(res, 'mimir_access');
  const refresh = setCookieOf(res, 'mimir_refresh');
  expect(access).toMatch(/^mimir_access=;/);
  expect(access).toContain('Path=/;');
  expect(access).toContain('Expires=Thu, 01 Jan 1970');
  expect(refresh).toMatch(/^mimir_refresh=;/);
  expect(refresh).toContain('Path=/api/auth');
  expect(refresh).toContain('Expires=Thu, 01 Jan 1970');
}

describe('Auth API', () => {
  let auth: TestAuth;
  let projects: InMemoryProjectRepository;
  let app: ReturnType<typeof createTestApp>;

  async function seedUser(id = USER_ID, email = 'me@mimir.dev', emailVerified = true) {
    return auth.users.seed(
      { id, name: 'Me', email, timezone: 'America/Argentina/Buenos_Aires', emailVerified },
      await auth.hasher.hash(PASSWORD),
    );
  }

  function login(email = 'me@mimir.dev', password = PASSWORD) {
    return request(app).post('/api/auth/login').send({ email, password });
  }

  beforeEach(async () => {
    auth = createTestAuth();
    projects = new InMemoryProjectRepository();
    app = createTestApp({ auth, modules: [createProjectsModule(projects)], signedIn: false });
    await seedUser();
  });

  describe('POST /api/auth/login', () => {
    it('returns the user and sets the access and refresh cookies', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: '  Me@Mimir.dev ', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ user: ME });
      const access = setCookieOf(res, 'mimir_access');
      expect(access).toContain('HttpOnly');
      expect(access).toContain('SameSite=Lax');
      expect(access).toContain('Path=/;');
      expect(access).toContain(`Expires=${new Date(auth.now() + 15 * MINUTE).toUTCString()}`);
      expect(access).not.toContain('Secure');
      const refresh = setCookieOf(res, 'mimir_refresh');
      expect(refresh).toMatch(/^mimir_refresh=[A-Za-z0-9_-]{43};/);
      expect(refresh).toContain('HttpOnly');
      expect(refresh).toContain('SameSite=Lax');
      expect(refresh).toContain('Path=/api/auth');
      expect(refresh).toContain(`Expires=${new Date(auth.now() + 30 * DAY).toUTCString()}`);
      expect(refresh).not.toContain('Secure');
      expect(setCookies(res).some((value) => value.startsWith('mimir_session='))).toBe(false);
      expect(JSON.stringify(res.body)).not.toContain('scrypt');
    });

    it('signs the access token with HS256, the user as sub, the mimir issuer and audience, and a 15-minute expiry', async () => {
      const res = await login();
      const token = valueOf(setCookieOf(res, 'mimir_access'));

      expect(decodeProtectedHeader(token).alg).toBe('HS256');
      const claims = decodeJwt(token);
      expect(claims).toMatchObject({ sub: USER_ID, iss: 'mimir', aud: 'mimir-web', iat: auth.now() / 1000 });
      expect(claims.exp).toBe(auth.now() / 1000 + 15 * 60);
    });

    it('stores only the SHA-256 of the refresh token, in a new family, expiring after the session TTL', async () => {
      const res = await login();
      const token = valueOf(setCookieOf(res, 'mimir_refresh'));

      const rows = [...auth.sessions.rows.values()];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userId: USER_ID, tokenHash: hashSessionToken(token), usedAt: null });
      expect(rows[0]?.familyId).toMatch(/^[0-9a-f-]{36}$/);
      expect(rows[0]?.expiresAt.getTime()).toBe(auth.now() + 30 * DAY);
    });

    it('adds Secure to both cookies when COOKIE_SECURE is on', async () => {
      auth = createTestAuth({ cookieSecure: true });
      await seedUser();
      app = createTestApp({ auth, signedIn: false });

      const signedIn = await login();
      const logout = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));

      for (const res of [signedIn, logout]) {
        expect(setCookieOf(res, 'mimir_access')).toContain('Secure');
        expect(setCookieOf(res, 'mimir_refresh')).toContain('Secure');
      }
    });

    it('answers a wrong password and an unknown email with the same 401 body and no cookie', async () => {
      const wrongPassword = await login('me@mimir.dev', 'nope-nope-nope');
      const unknownEmail = await login('who@mimir.dev');

      for (const res of [wrongPassword, unknownEmail]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual(INVALID);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('rejects a user without a password the same way', async () => {
      auth.users.seed({ id: OTHER_ID, name: 'Legacy', email: 'legacy@mimir.dev', timezone: 'UTC' });

      const res = await login('legacy@mimir.dev');

      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID);
    });

    it('answers 403 EMAIL_NOT_VERIFIED to an unverified user only after the password matches', async () => {
      await seedUser(OTHER_ID, 'pending@mimir.dev', false);

      const right = await login('pending@mimir.dev');
      const wrong = await login('pending@mimir.dev', 'nope-nope-nope');

      expect(right.status).toBe(403);
      expect(right.body).toEqual({
        error: { code: 'EMAIL_NOT_VERIFIED', message: 'Confirm your email before logging in' },
      });
      expect(right.headers['set-cookie']).toBeUndefined();
      expect(wrong.status).toBe(401);
      expect(wrong.body).toEqual(INVALID);
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('rejects a missing email or password with 400 before checking anything', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('refuses with 429 after 10 failures for one email, even with the right password', async () => {
      for (let i = 0; i < 10; i += 1) {
        const res = await login('me@mimir.dev', `wrong-${i}-password`);
        expect(res.status).toBe(401);
      }

      const blocked = await login();

      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
      expect(blocked.body.error.details).toEqual({ retryAfterSeconds: 15 * 60 });
      expect(blocked.headers['set-cookie']).toBeUndefined();
    });

    it('counts parallel guesses before checking them, so a burst still stops at 10', async () => {
      const results = await Promise.all(Array.from({ length: 30 }, (_, i) => login('me@mimir.dev', `burst-${i}-password`)));

      expect(results.filter((res) => res.status === 401)).toHaveLength(10);
      expect(results.filter((res) => res.status === 429)).toHaveLength(20);
    });

    it('does not count successful logins against the limit', async () => {
      for (let i = 0; i < 11; i += 1) {
        expect((await login()).status).toBe(200);
      }
    });

    it('allows the email again once the 15-minute window passes', async () => {
      for (let i = 0; i < 10; i += 1) await login('me@mimir.dev', `wrong-${i}-password`);
      auth.advance(15 * MINUTE);

      expect((await login()).status).toBe(200);
    });

    it('refuses with 429 after 10 failures from one IP across different emails', async () => {
      for (let i = 0; i < 10; i += 1) await login(`user${i}@mimir.dev`);

      expect((await login()).status).toBe(429);
    });

    it('keys the IP limit on the forwarded client address only when the proxy is trusted', async () => {
      app = createTestApp({ auth, signedIn: false, trustProxy: true });
      for (let i = 0; i < 10; i += 1) {
        await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', '203.0.113.7')
          .send({ email: `user${i}@mimir.dev`, password: PASSWORD });
      }

      const otherClient = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.8')
        .send({ email: 'me@mimir.dev', password: PASSWORD });
      const sameClient = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.7')
        .send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(otherClient.status).toBe(200);
      expect(sameClient.status).toBe(429);
    });

    it('resets the email counter after a successful login', async () => {
      for (let i = 0; i < 9; i += 1) await login('me@mimir.dev', `wrong-${i}-password`);
      expect((await login()).status).toBe(200);

      // Counted per IP too, so use a trusted proxy to vary the client and isolate the email counter.
      app = createTestApp({ auth, signedIn: false, trustProxy: true });
      for (let i = 0; i < 9; i += 1) {
        await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', '198.51.100.1')
          .send({ email: 'me@mimir.dev', password: `again-${i}-password` });
      }
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '198.51.100.2')
        .send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(res.status).toBe(200);
    });

    it('deletes the user\u0027s expired refresh tokens when they log in again', async () => {
      await login();
      auth.advance(30 * DAY);

      await login();

      expect(auth.sessions.rows.size).toBe(1);
    });
  });

  describe('access-token-protected routes', () => {
    it('answers 401 UNAUTHENTICATED without a cookie', async () => {
      const res = await request(app).get('/api/projects');

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
    });

    it('answers 401 for a garbage, malformed, or old opaque session token', async () => {
      const garbage = await request(app).get('/api/projects').set('Cookie', 'mimir_access=not-a-jwt');
      const malformed = await request(app).get('/api/projects').set('Cookie', 'mimir_access=%E0%A4%A');
      const legacy = await request(app).get('/api/projects').set('Cookie', 'mimir_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');

      for (const res of [garbage, malformed, legacy]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual(UNAUTHENTICATED);
      }
    });

    it('answers 401 for a token with another secret, issuer, audience, or algorithm', async () => {
      const iat = Math.floor(auth.now() / 1000);
      const sign = (secret: string, issuer: string, audience: string) =>
        new SignJWT({})
          .setProtectedHeader({ alg: 'HS256' })
          .setSubject(USER_ID)
          .setIssuer(issuer)
          .setAudience(audience)
          .setIssuedAt(iat)
          .setExpirationTime(iat + 900)
          .sign(new TextEncoder().encode(secret));
      const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
        JSON.stringify({ sub: USER_ID, iss: 'mimir', aud: 'mimir-web', iat, exp: iat + 900 }),
      ).toString('base64url')}.`;
      const tokens = [
        await sign('another-secret-that-is-also-32-characters', 'mimir', 'mimir-web'),
        await sign(TEST_JWT_SECRET, 'someone-else', 'mimir-web'),
        await sign(TEST_JWT_SECRET, 'mimir', 'another-app'),
        unsigned,
      ];

      for (const token of tokens) {
        const res = await request(app).get('/api/projects').set('Cookie', `mimir_access=${token}`);
        expect(res.status).toBe(401);
        expect(res.body).toEqual(UNAUTHENTICATED);
      }
      // The control: the same claims with the right secret are accepted.
      const valid = await sign(TEST_JWT_SECRET, 'mimir', 'mimir-web');
      expect((await request(app).get('/api/projects').set('Cookie', `mimir_access=${valid}`)).status).toBe(200);
    });

    it('serves the route with the access cookie from login, as that user', async () => {
      const cookie = cookieHeader(await login());

      const created = await request(app).post('/api/projects').set('Cookie', `theme=dark; ${cookie}`).send({ name: 'Mine' });
      const listed = await request(app).get('/api/projects').set('Cookie', cookie);

      expect(created.status).toBe(201);
      expect(listed.status).toBe(200);
      expect(listed.body.data).toHaveLength(1);
      expect(await projects.listByUser(USER_ID)).toHaveLength(1);
    });

    it('checks only the access token, without looking up refresh tokens', async () => {
      const cookie = cookieHeader(await login());
      auth.sessions.rows.clear();

      expect((await request(app).get('/api/projects').set('Cookie', cookie)).status).toBe(200);
    });

    it('rejects the access token with 401 once its 15 minutes pass', async () => {
      const cookie = cookieHeader(await login());
      auth.advance(15 * MINUTE - 1000);
      expect((await request(app).get('/api/projects').set('Cookie', cookie)).status).toBe(200);

      auth.advance(1000);
      const res = await request(app).get('/api/projects').set('Cookie', cookie);

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
    });

    it('still answers 404 for another user\u0027s resource', async () => {
      const theirs = await projects.create({ userId: OTHER_ID, name: 'Theirs', description: null });

      const res = await request(app).get(`/api/projects/${theirs.id}`).set('Cookie', await sessionCookieFor(auth, USER_ID));

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('keeps /health public', async () => {
      expect((await request(app).get('/health')).status).toBe(200);
    });
  });

  describe('POST /api/auth/refresh', () => {
    it('rotates the refresh token in its family, keeping its expiry, and issues a new access token', async () => {
      const signedIn = await login();
      const oldToken = valueOf(setCookieOf(signedIn, 'mimir_refresh'));
      auth.advance(DAY);

      const res = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ user: ME });
      const newToken = valueOf(setCookieOf(res, 'mimir_refresh'));
      expect(newToken).not.toBe(oldToken);
      const loginTime = auth.now() - DAY;
      expect(setCookieOf(res, 'mimir_refresh')).toContain(`Expires=${new Date(loginTime + 30 * DAY).toUTCString()}`);
      expect(setCookieOf(res, 'mimir_refresh')).toContain('Path=/api/auth');
      expect(setCookieOf(res, 'mimir_access')).toContain(`Expires=${new Date(auth.now() + 15 * MINUTE).toUTCString()}`);
      const rows = [...auth.sessions.rows.values()];
      const old = rows.find((row) => row.tokenHash === hashSessionToken(oldToken));
      const successor = rows.find((row) => row.tokenHash === hashSessionToken(newToken));
      expect(old?.usedAt?.getTime()).toBe(auth.now());
      expect(successor).toMatchObject({ userId: USER_ID, familyId: old?.familyId, usedAt: null });
      expect(successor?.expiresAt.getTime()).toBe(loginTime + 30 * DAY);
      expect((await request(app).get('/api/projects').set('Cookie', cookieHeader(res))).status).toBe(200);
    });

    it('keeps an absolute 30-day lifetime: rotations do not extend it', async () => {
      let cookie = cookieHeader(await login());
      for (let day = 0; day < 29; day += 1) {
        auth.advance(DAY);
        const res = await request(app).post('/api/auth/refresh').set('Cookie', cookie);
        expect(res.status).toBe(200);
        cookie = cookieHeader(res);
      }
      auth.advance(DAY);

      const res = await request(app).post('/api/auth/refresh').set('Cookie', cookie);

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
      expectClearedCookies(res);
    });

    it('treats a used token as reuse: deletes the whole family, clears the cookies, and answers 401', async () => {
      const signedIn = await login();
      const elsewhere = await login();
      const rotated = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));
      expect(rotated.status).toBe(200);

      const replay = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));

      expect(replay.status).toBe(401);
      expect(replay.body).toEqual(UNAUTHENTICATED);
      expectClearedCookies(replay);
      // The successor died with its family; the other login is a different family and survives.
      expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(rotated))).status).toBe(401);
      expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(elsewhere))).status).toBe(200);
    });

    it('answers 401 and clears the cookies for a missing or unknown token', async () => {
      const missing = await request(app).post('/api/auth/refresh');
      const unknown = await request(app).post('/api/auth/refresh').set('Cookie', 'mimir_refresh=not-a-real-token');

      for (const res of [missing, unknown]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual(UNAUTHENTICATED);
        expectClearedCookies(res);
      }
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns the signed-in user', async () => {
      const res = await request(app).get('/api/auth/me').set('Cookie', await sessionCookieFor(auth, USER_ID));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ user: ME });
    });

    it('answers 401 UNAUTHENTICATED without an access token', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
    });
  });

  describe('GET /api/auth/options', () => {
    it('tells the web whether sign-up is open, without a session', async () => {
      const closed = await request(app).get('/api/auth/options');
      const open = await request(createTestApp({ auth: createTestAuth({ signupEnabled: true }), signedIn: false })).get(
        '/api/auth/options',
      );

      expect(closed.status).toBe(200);
      expect(closed.body).toEqual({ signupEnabled: false, googleClientId: null });
      expect(open.body).toEqual({ signupEnabled: true, googleClientId: null });
    });
  });

  describe('POST /api/auth/logout', () => {
    it('deletes the refresh token family, clears both cookies, and answers 204', async () => {
      const signedIn = await login();
      const elsewhere = await login();
      const rotated = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));

      const res = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(rotated));

      expect(res.status).toBe(204);
      expectClearedCookies(res);
      expect([...auth.sessions.rows.values()].map((row) => row.tokenHash)).toEqual([
        hashSessionToken(valueOf(setCookieOf(elsewhere, 'mimir_refresh'))),
      ]);
      expect((await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(rotated))).status).toBe(401);
    });

    it('answers 204 and clears the cookies without a session too', async () => {
      const res = await request(app).post('/api/auth/logout');

      expect(res.status).toBe(204);
      expectClearedCookies(res);
    });
  });

  describe('POST /api/auth/signup', () => {
    const body = { name: 'New', email: 'New@Mimir.dev', password: 'a long password', timezone: 'Europe/Madrid' };

    it('answers 403 SIGNUP_DISABLED by default and creates nothing', async () => {
      const valid = await request(app).post('/api/auth/signup').send(body);
      const invalid = await request(app).post('/api/auth/signup').send({});

      for (const res of [valid, invalid]) {
        expect(res.status).toBe(403);
        expect(res.body).toEqual({ error: { code: 'SIGNUP_DISABLED', message: 'Sign-up is disabled' } });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.users.count()).toBe(1);
      expect(auth.mailer.sent).toHaveLength(0);
    });

    describe('when SIGNUP_ENABLED is true', () => {
      beforeEach(async () => {
        auth = createTestAuth({ signupEnabled: true });
        app = createTestApp({ auth, signedIn: false });
        await seedUser();
      });

      it('creates an unverified user, issues no session, and emails a 24-hour verification link', async () => {
        const res = await request(app).post('/api/auth/signup').send(body);

        expect(res.status).toBe(201);
        expect(res.body).toEqual({
          user: { id: expect.any(String), name: 'New', email: 'new@mimir.dev', timezone: 'Europe/Madrid', emailVerified: false },
          verificationRequired: true,
        });
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(auth.sessions.rows.size).toBe(0);
        expect(auth.users.passwordHashOf(res.body.user.id)).toMatch(/^scrypt\$/);
        expect(auth.mailer.sent).toHaveLength(1);
        const [message] = auth.mailer.sent;
        expect(message?.to).toBe('new@mimir.dev');
        expect(message?.subject).toBe('Confirm your Mimir account');
        const token = auth.mailer.lastTokenFor('new@mimir.dev');
        expect(message?.text).toContain(`${TEST_APP_URL}/verify-email?token=${token}`);
        expect(message?.html).toContain(`${TEST_APP_URL}/verify-email?token=${token}`);
        expect(auth.verifications.rows).toEqual([
          { userId: res.body.user.id, tokenHash: hashSessionToken(token), expiresAt: new Date(auth.now() + DAY) },
        ]);
        expect((await login('new@mimir.dev', body.password)).status).toBe(403);
      });

      it('defaults the time zone when none is sent', async () => {
        const { timezone: _timezone, ...withoutZone } = body;

        const res = await request(app).post('/api/auth/signup').send(withoutZone);

        expect(res.body.user.timezone).toBe('UTC');
      });

      it('rejects a short password, an invalid email, and an unknown time zone with 400', async () => {
        const short = await request(app).post('/api/auth/signup').send({ ...body, password: 'short' });
        const email = await request(app).post('/api/auth/signup').send({ ...body, email: 'nope' });
        const zone = await request(app).post('/api/auth/signup').send({ ...body, timezone: 'Mars/Olympus' });

        expect([short.status, email.status, zone.status]).toEqual([400, 400, 400]);
        expect(auth.users.count()).toBe(1);
        expect(auth.mailer.sent).toHaveLength(0);
      });

      it('answers 409 EMAIL_TAKEN for the email of a verified account and changes nothing', async () => {
        const hashBefore = auth.users.passwordHashOf(USER_ID);

        const res = await request(app).post('/api/auth/signup').send({ ...body, email: ' ME@mimir.DEV' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_TAKEN');
        expect(auth.users.count()).toBe(1);
        expect(auth.users.passwordHashOf(USER_ID)).toBe(hashBefore);
        expect(auth.mailer.sent).toHaveLength(0);
      });

      it('answers 409 EMAIL_TAKEN for an account without a password, which only the CLI can set up', async () => {
        auth.users.seed({ id: OTHER_ID, name: 'Legacy', email: 'legacy@mimir.dev', timezone: 'UTC', emailVerified: false });

        const res = await request(app).post('/api/auth/signup').send({ ...body, email: 'legacy@mimir.dev' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_TAKEN');
        expect(auth.users.passwordHashOf(OTHER_ID)).toBeNull();
        expect(auth.mailer.sent).toHaveLength(0);
      });

      it('keeps the first password of an unverified account signing up again and only sends a new link', async () => {
        const first = await request(app).post('/api/auth/signup').send(body);
        const firstToken = auth.mailer.lastTokenFor('new@mimir.dev');

        const second = await request(app)
          .post('/api/auth/signup')
          .send({ name: 'Renamed', email: 'new@mimir.dev', password: 'another long password', timezone: 'Asia/Tokyo' });

        expect(second.status).toBe(201);
        // Someone else signing up with this inbox cannot replace the password before it is verified.
        expect(second.body).toEqual({ user: first.body.user, verificationRequired: true });
        expect(auth.users.count()).toBe(2);
        const secondToken = auth.mailer.lastTokenFor('new@mimir.dev');
        expect(secondToken).not.toBe(firstToken);
        expect(auth.verifications.rows.map((row) => row.tokenHash)).toEqual([hashSessionToken(secondToken)]);
        const storedHash = auth.users.passwordHashOf(first.body.user.id) ?? '';
        expect(await auth.hasher.verify('another long password', storedHash)).toBe(false);
        expect(await auth.hasher.verify(body.password, storedHash)).toBe(true);
      });

      it('keeps the user and answers 201 when the email cannot be sent, logging the failure', async () => {
        auth.mailer.failure = new Error('Resend is down');

        const res = await request(app).post('/api/auth/signup').send(body);

        expect(res.status).toBe(201);
        expect(res.body.verificationRequired).toBe(true);
        expect(await auth.users.findById(res.body.user.id)).not.toBeNull();
        expect(auth.logged).toHaveLength(1);
        expect(String(auth.logged[0]?.[0])).toContain('verification email');
      });
    });
  });

  describe('POST /api/auth/verify-email', () => {
    let userId: string;
    let token: string;

    beforeEach(async () => {
      auth = createTestAuth({ signupEnabled: true });
      app = createTestApp({ auth, modules: [createProjectsModule(projects)], signedIn: false });
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ name: 'New', email: 'new@mimir.dev', password: 'a long password' });
      userId = res.body.user.id;
      token = auth.mailer.lastTokenFor('new@mimir.dev');
    });

    it('verifies the email, consumes the token, and signs the user in', async () => {
      const res = await request(app).post('/api/auth/verify-email').send({ token });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: { id: userId, name: 'New', email: 'new@mimir.dev', timezone: 'UTC', emailVerified: true },
      });
      expect(auth.users.emailVerifiedAtOf(userId)?.getTime()).toBe(auth.now());
      expect(auth.verifications.rows).toHaveLength(0);
      expect(setCookieOf(res, 'mimir_refresh')).toContain('Path=/api/auth');
      expect([...auth.sessions.rows.values()]).toHaveLength(1);
      expect((await request(app).get('/api/projects').set('Cookie', cookieHeader(res))).status).toBe(200);
      expect((await login('new@mimir.dev', 'a long password')).status).toBe(200);
    });

    it('answers 400 INVALID_VERIFICATION_TOKEN for a used, unknown, or expired token', async () => {
      expect((await request(app).post('/api/auth/verify-email').send({ token })).status).toBe(200);
      const used = await request(app).post('/api/auth/verify-email').send({ token });
      const unknown = await request(app).post('/api/auth/verify-email').send({ token: 'not-a-real-token' });

      await request(app).post('/api/auth/signup').send({ name: 'Late', email: 'late@mimir.dev', password: 'a long password' });
      const lateToken = auth.mailer.lastTokenFor('late@mimir.dev');
      auth.advance(DAY);
      const expired = await request(app).post('/api/auth/verify-email').send({ token: lateToken });

      for (const res of [used, unknown, expired]) {
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'This verification link is invalid or has expired' },
        });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect((await auth.users.findCredentialsByEmail('late@mimir.dev'))?.user.emailVerified).toBe(false);
    });

    it('rejects a missing token with 400 VALIDATION_ERROR', async () => {
      const res = await request(app).post('/api/auth/verify-email').send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/auth/resend-verification', () => {
    beforeEach(async () => {
      auth = createTestAuth({ signupEnabled: true });
      app = createTestApp({ auth, signedIn: false });
      await seedUser();
      await seedUser(OTHER_ID, 'pending@mimir.dev', false);
    });

    function resend(email: string) {
      return request(app).post('/api/auth/resend-verification').send({ email });
    }

    it('answers 202 with no body whether or not the account exists or is verified', async () => {
      for (const email of ['who@mimir.dev', 'me@mimir.dev', 'pending@mimir.dev']) {
        const res = await resend(email);
        expect(res.status).toBe(202);
        expect(res.text).toBe('');
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.mailer.sent.map((message) => message.to)).toEqual(['pending@mimir.dev']);
    });

    it('sends a new link that replaces the previous one', async () => {
      await resend(' Pending@Mimir.dev');
      const first = auth.mailer.lastTokenFor('pending@mimir.dev');
      await resend('pending@mimir.dev');
      const second = auth.mailer.lastTokenFor('pending@mimir.dev');

      expect(auth.verifications.rows.map((row) => row.tokenHash)).toEqual([hashSessionToken(second)]);
      expect((await request(app).post('/api/auth/verify-email').send({ token: first })).status).toBe(400);
      expect((await request(app).post('/api/auth/verify-email').send({ token: second })).status).toBe(200);
    });

    it('sends at most 3 emails per address in 15 minutes, still answering 202', async () => {
      const statuses = [];
      for (let i = 0; i < 5; i += 1) statuses.push((await resend('pending@mimir.dev')).status);

      expect(statuses).toEqual([202, 202, 202, 202, 202]);
      expect(auth.mailer.sent).toHaveLength(3);

      auth.advance(15 * MINUTE);
      await resend('pending@mimir.dev');
      expect(auth.mailer.sent).toHaveLength(4);
    });

    it('counts the sign-up email against the same limit', async () => {
      await request(app).post('/api/auth/signup').send({ name: 'New', email: 'new@mimir.dev', password: 'a long password' });
      for (let i = 0; i < 3; i += 1) await resend('new@mimir.dev');

      expect(auth.mailer.sent.filter((message) => message.to === 'new@mimir.dev')).toHaveLength(3);
    });

    it('does not count requests that send nothing', async () => {
      for (let i = 0; i < 5; i += 1) await resend('who@mimir.dev');
      await auth.users.create({
        name: 'Late',
        email: 'who@mimir.dev',
        timezone: 'UTC',
        passwordHash: await auth.hasher.hash(PASSWORD),
        emailVerifiedAt: null,
      });

      await resend('who@mimir.dev');

      expect(auth.mailer.sent.map((message) => message.to)).toEqual(['who@mimir.dev']);
    });

    it('answers 202 even when the email cannot be sent, logging the failure', async () => {
      auth.mailer.failure = new Error('Resend is down');

      const res = await resend('pending@mimir.dev');

      expect(res.status).toBe(202);
      expect(auth.logged).toHaveLength(1);
    });
  });
});
