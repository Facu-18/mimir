import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { createProjectsModule } from '../../src/modules/projects/index.js';
import { InMemoryProjectRepository } from '../support/in-memory-project-repository.js';
import { type TestAuth, createTestApp, createTestAuth, sessionCookieFor } from '../support/test-app.js';

const USER_ID = '00000000-0000-4000-8000-0000000000a1';
const OTHER_ID = '00000000-0000-4000-8000-0000000000a2';
const PASSWORD = 'correct horse battery';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const INVALID = { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } };
const UNAUTHENTICATED = { error: { code: 'UNAUTHENTICATED', message: 'You need to log in' } };

function setCookieOf(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((value) => value.startsWith('mimir_session='));
  if (!cookie) throw new Error('no mimir_session cookie was set');
  return cookie;
}

/** The `name=value` part of a Set-Cookie header, as the browser sends it back. */
function cookiePair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
}

describe('Auth API', () => {
  let auth: TestAuth;
  let projects: InMemoryProjectRepository;
  let app: ReturnType<typeof createTestApp>;

  async function seedUser(id = USER_ID, email = 'me@mimir.dev') {
    return auth.users.seed({ id, name: 'Me', email, timezone: 'America/Argentina/Buenos_Aires' }, await auth.hasher.hash(PASSWORD));
  }

  beforeEach(async () => {
    auth = createTestAuth();
    projects = new InMemoryProjectRepository();
    app = createTestApp({ auth, modules: [createProjectsModule(projects)], signedIn: false });
    await seedUser();
  });

  describe('POST /api/auth/login', () => {
    it('returns the user and sets an httpOnly, SameSite=Lax, Path=/ session cookie', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: '  Me@Mimir.dev ', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: { id: USER_ID, name: 'Me', email: 'me@mimir.dev', timezone: 'America/Argentina/Buenos_Aires' },
      });
      const cookie = setCookieOf(res);
      expect(cookie).toMatch(/^mimir_session=[A-Za-z0-9_-]{43};/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');
      expect(cookie).toContain('Expires=');
      expect(cookie).not.toContain('Secure');
      expect(JSON.stringify(res.body)).not.toContain('scrypt');
    });

    it('stores only the SHA-256 of the token, expiring after the session TTL', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });
      const token = cookiePair(setCookieOf(res)).slice('mimir_session='.length);

      const rows = [...auth.sessions.rows.values()];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userId: USER_ID, tokenHash: hashSessionToken(token) });
      expect(rows[0]?.expiresAt.getTime()).toBe(auth.now() + 30 * DAY);
    });

    it('adds Secure to the cookie when COOKIE_SECURE is on', async () => {
      auth = createTestAuth({ cookieSecure: true });
      await seedUser();
      app = createTestApp({ auth, signedIn: false });

      const login = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });
      const logout = await request(app).post('/api/auth/logout').set('Cookie', cookiePair(setCookieOf(login)));

      expect(setCookieOf(login)).toContain('Secure');
      expect(setCookieOf(logout)).toContain('Secure');
    });

    it('answers a wrong password and an unknown email with the same 401 body and no cookie', async () => {
      const wrongPassword = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: 'nope-nope-nope' });
      const unknownEmail = await request(app).post('/api/auth/login').send({ email: 'who@mimir.dev', password: PASSWORD });

      for (const res of [wrongPassword, unknownEmail]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual(INVALID);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('rejects a user without a password the same way', async () => {
      auth.users.seed({ id: OTHER_ID, name: 'Legacy', email: 'legacy@mimir.dev', timezone: 'UTC' });

      const res = await request(app).post('/api/auth/login').send({ email: 'legacy@mimir.dev', password: PASSWORD });

      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID);
    });

    it('rejects a missing email or password with 400 before checking anything', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('refuses with 429 after 10 failures for one email, even with the right password', async () => {
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: `wrong-${i}-password` });
        expect(res.status).toBe(401);
      }

      const blocked = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
      expect(blocked.body.error.details).toEqual({ retryAfterSeconds: 15 * 60 });
      expect(blocked.headers['set-cookie']).toBeUndefined();
    });

    it('counts parallel guesses before checking them, so a burst still stops at 10', async () => {
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: `burst-${i}-password` }),
        ),
      );

      expect(results.filter((res) => res.status === 401)).toHaveLength(10);
      expect(results.filter((res) => res.status === 429)).toHaveLength(20);
    });

    it('does not count successful logins against the limit', async () => {
      for (let i = 0; i < 11; i += 1) {
        const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });
        expect(res.status).toBe(200);
      }
    });

    it('allows the email again once the 15-minute window passes', async () => {
      for (let i = 0; i < 10; i += 1) {
        await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: `wrong-${i}-password` });
      }
      auth.advance(15 * MINUTE);

      const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(res.status).toBe(200);
    });

    it('refuses with 429 after 10 failures from one IP across different emails', async () => {
      for (let i = 0; i < 10; i += 1) {
        await request(app).post('/api/auth/login').send({ email: `user${i}@mimir.dev`, password: PASSWORD });
      }

      const res = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(res.status).toBe(429);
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
      for (let i = 0; i < 9; i += 1) {
        await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: `wrong-${i}-password` });
      }
      expect((await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD })).status).toBe(200);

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

    it('deletes the user\x27s expired sessions when they log in again', async () => {
      sessionCookieFor(auth, USER_ID, 1000);
      auth.advance(2000);

      await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });

      expect(auth.sessions.rows.size).toBe(1);
    });
  });

  describe('session-protected routes', () => {
    it('answers 401 UNAUTHENTICATED without a cookie', async () => {
      const res = await request(app).get('/api/projects');

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
    });

    it('answers 401 for an unknown or malformed token', async () => {
      const unknown = await request(app).get('/api/projects').set('Cookie', 'mimir_session=not-a-real-token');
      const malformed = await request(app).get('/api/projects').set('Cookie', 'mimir_session=%E0%A4%A');

      expect(unknown.status).toBe(401);
      expect(malformed.status).toBe(401);
    });

    it('serves the route with the cookie from login, as that user', async () => {
      const login = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });
      const cookie = cookiePair(setCookieOf(login));

      const created = await request(app).post('/api/projects').set('Cookie', `theme=dark; ${cookie}`).send({ name: 'Mine' });
      const listed = await request(app).get('/api/projects').set('Cookie', cookie);

      expect(created.status).toBe(201);
      expect(listed.status).toBe(200);
      expect(listed.body.data).toHaveLength(1);
      expect(await projects.listByUser(USER_ID)).toHaveLength(1);
    });

    it('rejects an expired session with 401 and deletes it', async () => {
      const cookie = sessionCookieFor(auth, USER_ID, DAY);
      expect((await request(app).get('/api/projects').set('Cookie', cookie)).status).toBe(200);

      auth.advance(DAY);
      const res = await request(app).get('/api/projects').set('Cookie', cookie);

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('still answers 404 for another user\x27s resource', async () => {
      const theirs = await projects.create({ userId: OTHER_ID, name: 'Theirs', description: null });

      const res = await request(app).get(`/api/projects/${theirs.id}`).set('Cookie', sessionCookieFor(auth, USER_ID));

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('keeps /health public', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns the signed-in user', async () => {
      const res = await request(app).get('/api/auth/me').set('Cookie', sessionCookieFor(auth, USER_ID));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: { id: USER_ID, name: 'Me', email: 'me@mimir.dev', timezone: 'America/Argentina/Buenos_Aires' },
      });
    });

    it('answers 401 UNAUTHENTICATED without a session', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHENTICATED);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('deletes the session, clears the cookie, and answers 204', async () => {
      const login = await request(app).post('/api/auth/login').send({ email: 'me@mimir.dev', password: PASSWORD });
      const cookie = cookiePair(setCookieOf(login));

      const res = await request(app).post('/api/auth/logout').set('Cookie', cookie);

      expect(res.status).toBe(204);
      const cleared = setCookieOf(res);
      expect(cleared).toMatch(/^mimir_session=;/);
      expect(cleared).toContain('Expires=Thu, 01 Jan 1970');
      expect(cleared).toContain('Path=/');
      expect(auth.sessions.rows.size).toBe(0);
      expect((await request(app).get('/api/projects').set('Cookie', cookie)).status).toBe(401);
    });

    it('answers 204 without a session too', async () => {
      const res = await request(app).post('/api/auth/logout');

      expect(res.status).toBe(204);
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
    });

    describe('when SIGNUP_ENABLED is true', () => {
      beforeEach(() => {
        auth = createTestAuth({ signupEnabled: true });
        app = createTestApp({ auth, signedIn: false });
      });

      it('creates the user with a hashed password and signs them in', async () => {
        const res = await request(app).post('/api/auth/signup').send(body);

        expect(res.status).toBe(201);
        expect(res.body.user).toMatchObject({ name: 'New', email: 'new@mimir.dev', timezone: 'Europe/Madrid' });
        const cookie = cookiePair(setCookieOf(res));
        expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).body.user.id).toBe(res.body.user.id);
        expect(auth.users.passwordHashOf(res.body.user.id)).toMatch(/^scrypt\$/);
        expect((await request(app).post('/api/auth/login').send({ email: 'new@mimir.dev', password: body.password })).status).toBe(200);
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
        expect(auth.users.count()).toBe(0);
      });

      it('answers 409 EMAIL_TAKEN for an existing email', async () => {
        await request(app).post('/api/auth/signup').send(body);

        const res = await request(app).post('/api/auth/signup').send({ ...body, email: ' new@mimir.DEV' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_TAKEN');
        expect(auth.users.count()).toBe(1);
      });
    });
  });
});
