import { describe, expect, it } from 'vitest';
import { LoginRateLimiter } from '../../src/modules/auth/application/login-rate-limiter.js';
import { generateSessionToken, hashSessionToken } from '../../src/modules/auth/application/session-token.js';
import { parseCookieHeader } from '../../src/modules/auth/http/cookies.js';
import { ScryptPasswordHasher } from '../../src/modules/auth/infrastructure/scrypt-password-hasher.js';

// Lives under test/http because that folder is part of the unit project; nothing here needs a database.
describe('ScryptPasswordHasher', () => {
  const hasher = new ScryptPasswordHasher();

  it('verifies the password it hashed and rejects any other', async () => {
    const hash = await hasher.hash('correct horse battery');

    expect(await hasher.verify('correct horse battery', hash)).toBe(true);
    expect(await hasher.verify('correct horse batterz', hash)).toBe(false);
    expect(await hasher.verify('', hash)).toBe(false);
  });

  it('records the scrypt parameters and a random salt in the hash, never the password', async () => {
    const first = await hasher.hash('correct horse battery');
    const second = await hasher.hash('correct horse battery');

    expect(first).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain('correct horse battery');
  });

  it('verifies hashes made with other parameters, so the cost can change later', async () => {
    const cheap = new ScryptPasswordHasher({ N: 1024, r: 8, p: 1 });
    const hash = await cheap.hash('correct horse battery');

    expect(hash.startsWith('scrypt$1024$8$1$')).toBe(true);
    expect(await hasher.verify('correct horse battery', hash)).toBe(true);
  });

  it('treats a malformed or foreign hash as a failed match instead of throwing', async () => {
    expect(await hasher.verify('anything', 'not-a-hash')).toBe(false);
    expect(await hasher.verify('anything', 'bcrypt$10$abc$def')).toBe(false);
    expect(await hasher.verify('anything', 'scrypt$0$8$1$AAAA$AAAA')).toBe(false);
    expect(await hasher.verify('anything', 'scrypt$999999999$8$1$AAAA$AAAA')).toBe(false);
  });
});

describe('session tokens', () => {
  it('generates distinct 32-byte url-safe tokens', () => {
    const a = generateSessionToken();
    const b = generateSessionToken();

    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a, 'base64url')).toHaveLength(32);
  });

  it('hashes a token with SHA-256 hex, deterministically', () => {
    expect(hashSessionToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hashSessionToken('abc')).toBe(hashSessionToken('abc'));
  });
});

describe('parseCookieHeader', () => {
  it('reads name=value pairs separated by semicolons', () => {
    expect(parseCookieHeader('a=1; mimir_session=tok_en; b=2')).toEqual({ a: '1', mimir_session: 'tok_en', b: '2' });
  });

  it('returns an empty object for a missing or empty header', () => {
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('')).toEqual({});
  });

  it('trims spaces, strips quotes, decodes values, and keeps the first duplicate', () => {
    expect(parseCookieHeader(' a = "x%20y" ;a=second;;  b=c=d ')).toEqual({ a: 'x y', b: 'c=d' });
  });

  it('skips pairs without a name or with an undecodable value', () => {
    expect(parseCookieHeader('=nameless; bad=%E0%A4%A; ok=1; flag')).toEqual({ ok: '1' });
  });

  it('does not let a cookie name reach the object prototype', () => {
    const cookies = parseCookieHeader('__proto__=x; constructor=y');

    expect(Object.getPrototypeOf(cookies)).toBeNull();
    expect(cookies['__proto__']).toBe('x');
  });
});

describe('LoginRateLimiter', () => {
  function limiterAt(start = 0) {
    let now = start;
    const limiter = new LoginRateLimiter({ maxFailures: 3, windowMs: 1000, now: () => now });
    return { limiter, advance: (ms: number) => (now += ms) };
  }

  it('blocks a key once it reaches the failure limit', () => {
    const { limiter } = limiterAt();

    limiter.recordFailure(['email:a']);
    limiter.recordFailure(['email:a']);
    expect(limiter.retryAfterMs(['email:a'])).toBe(0);

    limiter.recordFailure(['email:a']);
    expect(limiter.retryAfterMs(['email:a'])).toBe(1000);
    expect(limiter.retryAfterMs(['email:b'])).toBe(0);
  });

  it('blocks when any one of the keys is over the limit', () => {
    const { limiter } = limiterAt();
    for (let i = 0; i < 3; i += 1) limiter.recordFailure([`email:${i}`, 'ip:1']);

    expect(limiter.retryAfterMs(['email:new', 'ip:1'])).toBeGreaterThan(0);
    expect(limiter.retryAfterMs(['email:new', 'ip:2'])).toBe(0);
  });

  it('forgets failures once the window has passed', () => {
    const { limiter, advance } = limiterAt();
    for (let i = 0; i < 3; i += 1) limiter.recordFailure(['email:a']);

    advance(400);
    expect(limiter.retryAfterMs(['email:a'])).toBe(600);
    advance(600);
    expect(limiter.retryAfterMs(['email:a'])).toBe(0);
    limiter.recordFailure(['email:a']);
    expect(limiter.retryAfterMs(['email:a'])).toBe(0);
  });

  it('clears a key on reset without touching the others', () => {
    const { limiter } = limiterAt();
    for (let i = 0; i < 3; i += 1) limiter.recordFailure(['email:a', 'ip:1']);

    limiter.reset('email:a');

    expect(limiter.retryAfterMs(['email:a'])).toBe(0);
    expect(limiter.retryAfterMs(['ip:1'])).toBeGreaterThan(0);
  });
});
