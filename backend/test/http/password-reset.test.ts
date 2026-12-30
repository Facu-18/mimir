import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { createProjectsModule } from '../../src/modules/projects/index.js';
import { InMemoryProjectRepository } from '../support/in-memory-project-repository.js';
import { TEST_APP_URL, type TestAuth, createTestApp, createTestAuth } from '../support/test-app.js';

const USER_ID = '00000000-0000-4000-8000-0000000000b1';
const PENDING_ID = '00000000-0000-4000-8000-0000000000b2';
const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a brand new passphrase';
const MINUTE = 60 * 1000;
const INVALID_RESET = {
  error: { code: 'INVALID_RESET_TOKEN', message: 'This password reset link is invalid or has expired' },
};

function setCookies(res: request.Response): string[] {
  return (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

function setCookieOf(res: request.Response, name: 'mimir_access' | 'mimir_refresh'): string {
  const cookie = setCookies(res).find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`no ${name} cookie was set`);
  return cookie;
}

/** The `Cookie` request header a browser sends back after this response. */
function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((value) => value.split(';')[0])
    .join('; ');
}

describe('Password reset API', () => {
  let auth: TestAuth;
  let app: ReturnType<typeof createTestApp>;

  beforeEach(async () => {
    auth = createTestAuth({ signupEnabled: true });
    app = createTestApp({ auth, modules: [createProjectsModule(new InMemoryProjectRepository())], signedIn: false });
    const hash = await auth.hasher.hash(PASSWORD);
    auth.users.seed({ id: USER_ID, name: 'Me <b>', email: 'me@mimir.dev', timezone: 'UTC' }, hash);
    auth.users.seed(
      { id: PENDING_ID, name: 'Pending', email: 'pending@mimir.dev', timezone: 'UTC', emailVerified: false },
      hash,
    );
  });

  function forgot(email: unknown) {
    return request(app).post('/api/auth/forgot-password').send({ email });
  }

  function reset(token: unknown, password: unknown = NEW_PASSWORD) {
    return request(app).post('/api/auth/reset-password').send({ token, password });
  }

  function login(email: string, password: string) {
    return request(app).post('/api/auth/login').send({ email, password });
  }

  describe('POST /api/auth/forgot-password', () => {
    it('answers 202 with no body for an existing and an unknown email, emailing only the existing one', async () => {
      const known = await forgot(' Me@Mimir.dev ');
      const unknown = await forgot('who@mimir.dev');

      for (const res of [known, unknown]) {
        expect(res.status).toBe(202);
        expect(res.text).toBe('');
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.mailer.sent).toHaveLength(1);
      const [message] = auth.mailer.sent;
      expect(message?.to).toBe('me@mimir.dev');
      expect(message?.subject).toBe('Reset your Mimir password');
      const token = auth.mailer.lastResetTokenFor('me@mimir.dev');
      const link = `${TEST_APP_URL}/reset-password?token=${token}`;
      expect(message?.text).toContain(link);
      expect(message?.text).toContain('expires in 1 hour');
      expect(message?.text).toMatch(/did not ask .*ignore this email/);
      expect(message?.html).toContain(`href="${link}"`);
      expect(message?.html).toContain('Me &lt;b&gt;');
      expect(message?.html).not.toContain('<b>');
      expect(auth.passwordResets.rows).toEqual([
        { userId: USER_ID, tokenHash: hashSessionToken(token), expiresAt: new Date(auth.now() + 60 * MINUTE) },
      ]);
    });

    it('replaces the previous link: the old token then answers 400 INVALID_RESET_TOKEN', async () => {
      await forgot('me@mimir.dev');
      const first = auth.mailer.lastResetTokenFor('me@mimir.dev');
      await forgot('me@mimir.dev');
      const second = auth.mailer.lastResetTokenFor('me@mimir.dev');

      expect(auth.passwordResets.rows.map((row) => row.tokenHash)).toEqual([hashSessionToken(second)]);
      const old = await reset(first);
      expect(old.status).toBe(400);
      expect(old.body).toEqual(INVALID_RESET);
      expect((await reset(second)).status).toBe(200);
    });

    it('sends at most 3 reset emails per address in 15 minutes, still answering 202, apart from the verification limit', async () => {
      const statuses = [];
      for (let i = 0; i < 4; i += 1) statuses.push((await forgot('pending@mimir.dev')).status);

      expect(statuses).toEqual([202, 202, 202, 202]);
      expect(auth.mailer.sent).toHaveLength(3);

      // The verification emails of the same address keep their own budget.
      for (let i = 0; i < 3; i += 1) {
        await request(app).post('/api/auth/resend-verification').send({ email: 'pending@mimir.dev' });
      }
      expect(auth.mailer.sent).toHaveLength(6);
      expect(auth.mailer.sent.filter((message) => message.subject === 'Reset your Mimir password')).toHaveLength(3);

      auth.advance(15 * MINUTE);
      await forgot('pending@mimir.dev');
      expect(auth.mailer.sent).toHaveLength(7);
    });

    it('does not let verification emails use up the reset budget', async () => {
      for (let i = 0; i < 3; i += 1) {
        await request(app).post('/api/auth/resend-verification').send({ email: 'pending@mimir.dev' });
      }
      await forgot('pending@mimir.dev');

      expect(auth.mailer.lastResetTokenFor('pending@mimir.dev')).toEqual(expect.any(String));
    });

    it('answers 202 even when the email cannot be sent, logging the failure', async () => {
      auth.mailer.failure = new Error('Resend is down');

      const res = await forgot('me@mimir.dev');

      expect(res.status).toBe(202);
      expect(auth.logged).toHaveLength(1);
      expect(auth.logged[0]?.[0]).toBe('Could not send the password reset email');
    });

    it('rejects an empty or missing email with 400 VALIDATION_ERROR', async () => {
      for (const res of [await forgot(''), await request(app).post('/api/auth/forgot-password').send({})]) {
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
      expect(auth.mailer.sent).toHaveLength(0);
    });
  });

  describe('POST /api/auth/reset-password', () => {
    it('sets the new password, signs out every refresh token, consumes the link, and signs the user in', async () => {
      const before = await login('me@mimir.dev', PASSWORD);
      const oldRefresh = cookieHeader(before);
      await forgot('me@mimir.dev');
      const token = auth.mailer.lastResetTokenFor('me@mimir.dev');

      const res = await reset(token);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: { id: USER_ID, name: 'Me <b>', email: 'me@mimir.dev', timezone: 'UTC', emailVerified: true },
      });
      expect(setCookieOf(res, 'mimir_access')).toContain('HttpOnly');
      expect(setCookieOf(res, 'mimir_refresh')).toContain('Path=/api/auth');
      expect(auth.passwordResets.rows).toHaveLength(0);
      // Only the session the reset just started is left.
      expect([...auth.sessions.rows.values()]).toHaveLength(1);
      expect((await request(app).get('/api/projects').set('Cookie', cookieHeader(res))).status).toBe(200);

      expect((await request(app).post('/api/auth/refresh').set('Cookie', oldRefresh)).status).toBe(401);
      expect((await login('me@mimir.dev', PASSWORD)).status).toBe(401);
      expect((await login('me@mimir.dev', NEW_PASSWORD)).status).toBe(200);

      const again = await reset(token, 'yet another passphrase');
      expect(again.status).toBe(400);
      expect(again.body).toEqual(INVALID_RESET);
      expect((await login('me@mimir.dev', NEW_PASSWORD)).status).toBe(200);
    });

    it('marks an unverified account verified, since the link proves the inbox', async () => {
      await forgot('pending@mimir.dev');

      const res = await reset(auth.mailer.lastResetTokenFor('pending@mimir.dev'));

      expect(res.status).toBe(200);
      expect(res.body.user.emailVerified).toBe(true);
      expect(auth.users.emailVerifiedAtOf(PENDING_ID)?.getTime()).toBe(auth.now());
      expect((await login('pending@mimir.dev', NEW_PASSWORD)).status).toBe(200);
    });

    it('answers 400 INVALID_RESET_TOKEN for an expired or unknown token, changing nothing', async () => {
      await forgot('me@mimir.dev');
      const token = auth.mailer.lastResetTokenFor('me@mimir.dev');
      const hashBefore = auth.users.passwordHashOf(USER_ID);
      auth.advance(60 * MINUTE);

      const expired = await reset(token);
      const unknown = await reset('not-a-real-token');

      for (const res of [expired, unknown]) {
        expect(res.status).toBe(400);
        expect(res.body).toEqual(INVALID_RESET);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      expect(auth.users.passwordHashOf(USER_ID)).toBe(hashBefore);
      expect(auth.sessions.rows.size).toBe(0);
    });

    it('rejects a too-short password with 400 VALIDATION_ERROR without consuming the token', async () => {
      await forgot('me@mimir.dev');
      const token = auth.mailer.lastResetTokenFor('me@mimir.dev');

      const short = await reset(token, 'short');

      expect(short.status).toBe(400);
      expect(short.body.error.code).toBe('VALIDATION_ERROR');
      expect(short.body.error.details).toEqual([
        { path: 'password', message: 'Password must be at least 10 characters' },
      ]);
      expect(auth.passwordResets.rows).toHaveLength(1);
      expect((await reset(token)).status).toBe(200);
    });

    it('rejects a missing token with 400 VALIDATION_ERROR', async () => {
      const res = await request(app).post('/api/auth/reset-password').send({ password: NEW_PASSWORD });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
