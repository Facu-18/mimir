import { beforeEach, describe, expect, it } from 'vitest';
import { SetUserPassword } from '../../src/modules/auth/application/set-user-password.js';
import { parseSetPasswordArgs, runSetPassword } from '../../src/modules/auth/cli/set-password-command.js';
import { ScryptPasswordHasher } from '../../src/modules/auth/infrastructure/scrypt-password-hasher.js';
import { InMemorySessionRepository, InMemoryUserRepository } from '../support/in-memory-auth-repositories.js';

// Lives under test/http because that folder is part of the unit project; nothing here needs a database.
const LOCAL_ID = '00000000-0000-4000-8000-000000000001';
const PASSWORD = 'a long enough secret';

describe('user:set-password', () => {
  let users: InMemoryUserRepository;
  let sessions: InMemorySessionRepository;
  let hasher: ScryptPasswordHasher;
  let useCase: SetUserPassword;
  let out: string[];
  let err: string[];

  function run(argv: string[], password = PASSWORD) {
    return runSetPassword(argv, useCase, {
      readPassword: async () => password,
      print: (line) => out.push(line),
      printError: (line) => err.push(line),
    });
  }

  beforeEach(() => {
    users = new InMemoryUserRepository();
    sessions = new InMemorySessionRepository();
    hasher = new ScryptPasswordHasher({ N: 1024, r: 8, p: 1 });
    useCase = new SetUserPassword(users, sessions, hasher, 'America/Argentina/Buenos_Aires');
    out = [];
    err = [];
  });

  it('creates a user with the machine zone and a verifiable hash when the email is new', async () => {
    const code = await run(['  New@Mimir.dev ', 'Facu']);

    expect(code).toBe(0);
    const credentials = await users.findCredentialsByEmail('new@mimir.dev');
    expect(credentials?.user).toMatchObject({ name: 'Facu', timezone: 'America/Argentina/Buenos_Aires' });
    expect(await hasher.verify(PASSWORD, credentials?.passwordHash ?? '')).toBe(true);
    expect(credentials?.user.emailVerified).toBe(true);
    expect(out).toEqual(['Created user new@mimir.dev (America/Argentina/Buenos_Aires) with the new password.']);
  });

  it('honors --timezone and names a new user after the email when no name is given', async () => {
    await run(['solo@mimir.dev', '--timezone', 'Europe/Madrid']);

    expect((await users.findCredentialsByEmail('solo@mimir.dev'))?.user).toMatchObject({
      name: 'solo@mimir.dev',
      timezone: 'Europe/Madrid',
    });
  });

  it('sets the password of an existing user, keeping their id, name, and zone, verifying them, and signing them out', async () => {
    users.seed({ id: LOCAL_ID, name: 'Local user', email: 'local@mimir.dev', timezone: 'UTC', emailVerified: false });
    const expiresAt = new Date(Date.now() + 60_000);
    await sessions.create({ userId: LOCAL_ID, familyId: 'family-a', tokenHash: 'old', expiresAt });
    await sessions.create({ userId: LOCAL_ID, familyId: 'family-b', tokenHash: 'other', expiresAt });

    const code = await run(['local@mimir.dev']);

    expect(code).toBe(0);
    expect(users.count()).toBe(1);
    expect(await users.findById(LOCAL_ID)).toEqual({
      id: LOCAL_ID,
      name: 'Local user',
      email: 'local@mimir.dev',
      timezone: 'UTC',
      emailVerified: true,
    });
    expect(await hasher.verify(PASSWORD, users.passwordHashOf(LOCAL_ID) ?? '')).toBe(true);
    expect(sessions.rows.size).toBe(0);
    expect(out).toEqual(['Updated the password of local@mimir.dev; their existing sessions were signed out.']);
  });

  it('refuses a password shorter than 10 characters and stores nothing', async () => {
    const code = await run(['new@mimir.dev'], 'short');

    expect(code).toBe(1);
    expect(users.count()).toBe(0);
    expect(err).toEqual(['The password must be at least 10 characters']);
  });

  it('never prints the password or its hash', async () => {
    users.seed({ id: LOCAL_ID, name: 'Local user', email: 'local@mimir.dev', timezone: 'UTC' });
    await run(['local@mimir.dev']);
    await run(['new@mimir.dev', 'New']);

    const printed = [...out, ...err].join('\n');
    expect(printed).not.toContain(PASSWORD);
    expect(printed).not.toContain('scrypt');
  });

  it('prints usage and exits 2 for bad arguments, without reading a password', async () => {
    let asked = false;
    const code = await runSetPassword([], useCase, {
      readPassword: async () => {
        asked = true;
        return PASSWORD;
      },
      print: (line) => out.push(line),
      printError: (line) => err.push(line),
    });

    expect(code).toBe(2);
    expect(asked).toBe(false);
    expect(err[1]).toMatch(/^Usage: pnpm user:set-password/);
  });

  it('parses its arguments strictly', () => {
    expect(parseSetPasswordArgs(['a@b.c'])).toEqual({ email: 'a@b.c' });
    expect(parseSetPasswordArgs(['a@b.c', ' Name ', '--timezone', 'UTC'])).toEqual({
      email: 'a@b.c',
      name: 'Name',
      timezone: 'UTC',
    });
    expect(() => parseSetPasswordArgs(['not-an-email'])).toThrow('An email is required');
    expect(() => parseSetPasswordArgs(['a@b.c', 'Two', 'Words'])).toThrow('Too many arguments');
    expect(() => parseSetPasswordArgs(['a@b.c', '--timezone', 'Mars/Olympus'])).toThrow('Unknown time zone');
    expect(() => parseSetPasswordArgs(['a@b.c', '--password', 'x'])).toThrow();
  });
});
