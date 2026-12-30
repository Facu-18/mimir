import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaEmailVerificationRepository } from '../../src/modules/auth/infrastructure/prisma-email-verification-repository.js';
import { PrismaPasswordResetRepository } from '../../src/modules/auth/infrastructure/prisma-password-reset-repository.js';
import { PrismaSessionRepository } from '../../src/modules/auth/infrastructure/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/modules/users/infrastructure/prisma-user-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const users = new PrismaUserRepository(prisma);
const sessions = new PrismaSessionRepository(prisma);
const verifications = new PrismaEmailVerificationRepository(prisma);
const passwordResets = new PrismaPasswordResetRepository(prisma);
const newUser = { name: 'Me', email: 'me@mimir.dev', timezone: 'America/Argentina/Buenos_Aires', passwordHash: 'scrypt$x', emailVerifiedAt: null };
const FAMILY_A = '00000000-0000-4000-8000-00000000f00a';
const FAMILY_B = '00000000-0000-4000-8000-00000000f00b';

describe('PrismaUserRepository', () => {
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  it('creates a user and finds it by id and, with its hash, by email', async () => {
    const created = await users.create(newUser);

    expect(created).toEqual({
      id: expect.any(String),
      name: 'Me',
      email: 'me@mimir.dev',
      timezone: newUser.timezone,
      emailVerified: false,
    });
    expect(await users.findById(created.id)).toEqual(created);
    expect(await users.findCredentialsByEmail('me@mimir.dev')).toEqual({ user: created, passwordHash: 'scrypt$x' });
    expect(await users.findCredentialsByEmail('who@mimir.dev')).toBeNull();
    expect(await users.findById('00000000-0000-4000-8000-0000000000ff')).toBeNull();
  });

  it('refuses a second user with the same email as EMAIL_TAKEN', async () => {
    await users.create(newUser);

    await expect(users.create({ ...newUser, name: 'Twin' })).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
    expect(await prisma.user.count()).toBe(1);
  });

  it('updates the hash, and only the profile fields given, by email', async () => {
    const created = await users.create(newUser);

    const updated = await users.updateByEmail('me@mimir.dev', 'scrypt$y', { timezone: 'UTC' });

    expect(updated).toEqual({ ...created, timezone: 'UTC' });
    expect((await users.findCredentialsByEmail('me@mimir.dev'))?.passwordHash).toBe('scrypt$y');
    expect(await users.updateByEmail('who@mimir.dev', 'scrypt$z', {})).toBeNull();
    expect(await prisma.user.count()).toBe(1);
  });

  it('creates a verified user when given a verification time, and can mark one verified later', async () => {
    const at = new Date('2026-12-01T10:00:00Z');
    const verified = await users.create({ ...newUser, emailVerifiedAt: at });
    const pending = await users.create({ ...newUser, email: 'pending@mimir.dev' });

    expect(verified.emailVerified).toBe(true);
    expect(await users.markEmailVerified(pending.id, new Date('2026-12-02T10:00:00Z'))).toEqual({ ...pending, emailVerified: true });
    // An earlier verification time is kept.
    await users.markEmailVerified(verified.id, new Date('2026-12-03T10:00:00Z'));
    expect((await prisma.user.findUnique({ where: { id: verified.id } }))?.emailVerifiedAt).toEqual(at);
    expect(await users.markEmailVerified('00000000-0000-4000-8000-0000000000ff', at)).toBeNull();
  });

  it('updates an account by email only while it is unverified', async () => {
    const pending = await users.create(newUser);
    await users.create({ ...newUser, email: 'done@mimir.dev', emailVerifiedAt: new Date() });

    expect(await users.updateUnverifiedByEmail('me@mimir.dev', 'scrypt$new', { name: 'Renamed', timezone: 'UTC' })).toEqual({
      ...pending,
      name: 'Renamed',
      timezone: 'UTC',
    });
    expect((await users.findCredentialsByEmail('me@mimir.dev'))?.passwordHash).toBe('scrypt$new');
    expect(await users.updateUnverifiedByEmail('done@mimir.dev', 'scrypt$evil', { name: 'Evil' })).toBeNull();
    expect(await users.findCredentialsByEmail('done@mimir.dev')).toMatchObject({ user: { name: 'Me' }, passwordHash: 'scrypt$x' });
    expect(await users.updateUnverifiedByEmail('who@mimir.dev', 'scrypt$z', {})).toBeNull();
  });

  it('sets the verification time through updateByEmail, for the CLI', async () => {
    await users.create(newUser);

    const updated = await users.updateByEmail('me@mimir.dev', 'scrypt$y', { emailVerifiedAt: new Date() });

    expect(updated?.emailVerified).toBe(true);
  });

  it('keeps a user created before the auth migration, with a null password hash', async () => {
    // The pre-migration column set: no password_hash at all.
    await prisma.$executeRaw`INSERT INTO users (id, name, email, updated_at) VALUES ('00000000-0000-4000-8000-000000000001', 'Local user', 'local@mimir.dev', now())`;
    await prisma.project.create({ data: { userId: '00000000-0000-4000-8000-000000000001', name: 'Old project' } });

    const credentials = await users.findCredentialsByEmail('local@mimir.dev');

    expect(credentials).toEqual({
      user: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Local user',
        email: 'local@mimir.dev',
        timezone: 'UTC',
        emailVerified: false,
      },
      passwordHash: null,
    });
    await users.updateByEmail('local@mimir.dev', 'scrypt$new', {});
    expect(await prisma.project.count({ where: { userId: '00000000-0000-4000-8000-000000000001' } })).toBe(1);
  });
});

describe('PrismaUserRepository (Google accounts)', () => {
  const at = new Date('2026-12-01T10:00:00Z');

  beforeEach(() => resetDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  it('creates a verified user without a password, linked to a Google id, and finds it by that id', async () => {
    const created = await users.create({ ...newUser, passwordHash: null, emailVerifiedAt: at, googleId: 'google-1' });

    expect(created.emailVerified).toBe(true);
    expect(await users.findByGoogleId('google-1')).toEqual(created);
    expect(await users.findByGoogleId('google-2')).toBeNull();
    expect((await users.findCredentialsByEmail('me@mimir.dev'))?.passwordHash).toBeNull();
  });

  it('refuses a second user with the same Google id as EMAIL_TAKEN', async () => {
    await users.create({ ...newUser, googleId: 'google-1' });

    await expect(users.create({ ...newUser, email: 'twin@mimir.dev', googleId: 'google-1' })).rejects.toMatchObject({
      code: 'EMAIL_TAKEN',
    });
    expect(await prisma.user.count()).toBe(1);
  });

  it('links a verified account, keeping its password and its earlier verification time', async () => {
    const earlier = new Date('2026-11-01T10:00:00Z');
    const verified = await users.create({ ...newUser, emailVerifiedAt: earlier });

    const linked = await users.linkGoogle(verified.id, 'google-1', at, { clearPasswordIfUnverified: true });

    expect(linked).toEqual(verified);
    expect(await users.findByGoogleId('google-1')).toEqual(verified);
    expect((await users.findCredentialsByEmail('me@mimir.dev'))?.passwordHash).toBe('scrypt$x');
    expect((await prisma.user.findUnique({ where: { id: verified.id } }))?.emailVerifiedAt).toEqual(earlier);
  });

  it('links an unverified account, verifying it and clearing its password only when asked', async () => {
    const pending = await users.create(newUser);
    const kept = await users.create({ ...newUser, email: 'kept@mimir.dev' });

    expect(await users.linkGoogle(pending.id, 'google-1', at, { clearPasswordIfUnverified: true })).toEqual({
      ...pending,
      emailVerified: true,
    });
    await users.linkGoogle(kept.id, 'google-2', at, { clearPasswordIfUnverified: false });

    const rows = await prisma.user.findMany({ orderBy: { email: 'asc' }, select: { email: true, passwordHash: true, googleId: true, emailVerifiedAt: true } });
    expect(rows).toEqual([
      { email: 'kept@mimir.dev', passwordHash: 'scrypt$x', googleId: 'google-2', emailVerifiedAt: at },
      { email: 'me@mimir.dev', passwordHash: null, googleId: 'google-1', emailVerifiedAt: at },
    ]);
  });

  it('does not relink an account that already has a different Google id, and keeps its password', async () => {
    const at = new Date('2026-12-30T12:00:00Z');
    const owned = await users.create({ name: 'Owned', email: 'owned@mimir.dev', timezone: 'UTC', passwordHash: 'scrypt$x', emailVerifiedAt: null, googleId: 'google-old' });

    expect(await users.linkGoogle(owned.id, 'google-new', at, { clearPasswordIfUnverified: true })).toBeNull();
    expect(await users.findByGoogleId('google-old')).toMatchObject({ id: owned.id, emailVerified: false });
    expect((await users.findCredentialsByEmail('owned@mimir.dev'))?.passwordHash).toBe('scrypt$x');
  });

  it('refuses to link a Google id another user has, changing nothing, and answers null for a missing user', async () => {
    await users.create({ ...newUser, googleId: 'google-1' });
    const other = await users.create({ ...newUser, email: 'other@mimir.dev' });

    await expect(users.linkGoogle(other.id, 'google-1', at, { clearPasswordIfUnverified: true })).rejects.toMatchObject({
      code: 'EMAIL_TAKEN',
    });
    expect(await prisma.user.findUnique({ where: { id: other.id }, select: { passwordHash: true, googleId: true, emailVerifiedAt: true } })).toEqual({
      passwordHash: 'scrypt$x',
      googleId: null,
      emailVerifiedAt: null,
    });
    expect(await users.linkGoogle('00000000-0000-4000-8000-0000000000ff', 'google-3', at, { clearPasswordIfUnverified: true })).toBeNull();
  });
});

describe('users_google_id migration', () => {
  it('only adds the nullable google_id column and its unique index', () => {
    const dir = new URL('../../prisma/migrations/', import.meta.url);
    const name = readdirSync(dir).find((entry) => entry.endsWith('_users_google_id'));
    expect(name).toBeDefined();
    const sql = readFileSync(new URL(`${name}/migration.sql`, dir), 'utf8');
    const statements = sql
      .split(';')
      .map((statement) => statement.replace(/--.*$/gm, '').trim())
      .filter(Boolean);

    expect(statements).toEqual([
      expect.stringMatching(/^ALTER TABLE "users" ADD COLUMN\s+"google_id" TEXT$/),
      'CREATE UNIQUE INDEX "users_google_id_key" ON "users"("google_id")',
    ]);
  });
});

describe('add_auth migration', () => {
  it('only adds a nullable column, the sessions table, its indexes, and its foreign key', () => {
    const dir = new URL('../../prisma/migrations/', import.meta.url);
    const name = readdirSync(dir).find((entry) => entry.endsWith('_add_auth'));
    expect(name).toBeDefined();
    const sql = readFileSync(new URL(`${name}/migration.sql`, dir), 'utf8');
    const statements = sql
      .split(';')
      .map((statement) => statement.replace(/--.*$/gm, '').trim())
      .filter(Boolean);

    expect(statements).toHaveLength(5);
    expect(statements[0]).toMatch(/^ALTER TABLE "users" ADD COLUMN\s+"password_hash" TEXT$/);
    expect(statements[1]).toMatch(/^CREATE TABLE "sessions"/);
    expect(statements[2]).toMatch(/^CREATE UNIQUE INDEX "sessions_token_hash_key"/);
    expect(statements[3]).toMatch(/^CREATE INDEX "sessions_user_id_idx"/);
    expect(statements[4]).toMatch(/^ALTER TABLE "sessions" ADD CONSTRAINT .* ON DELETE CASCADE/);
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b|^\s*UPDATE\b/im);
  });
});

describe('jwt_refresh_and_email_verification migration', () => {
  const dir = new URL('../../prisma/migrations/', import.meta.url);
  const name = readdirSync(dir).find((entry) => entry.endsWith('_jwt_refresh_and_email_verification'));
  const sql = name ? readFileSync(new URL(`${name}/migration.sql`, dir), 'utf8') : '';

  it('deletes every session before adding the NOT NULL family column, and verifies only users with a password', () => {
    expect(name).toBeDefined();
    const deleteAt = sql.indexOf('DELETE FROM "sessions";');
    const familyAt = sql.indexOf('ADD COLUMN     "family_id" UUID NOT NULL');
    expect(deleteAt).toBeGreaterThanOrEqual(0);
    expect(familyAt).toBeGreaterThan(deleteAt);
    expect(sql).toMatch(/ADD COLUMN\s+"used_at" TIMESTAMPTZ\(3\)/);
    expect(sql).toMatch(/ADD COLUMN\s+"email_verified_at" TIMESTAMPTZ\(3\)/);
    expect(sql).toContain('UPDATE "users" SET "email_verified_at" = now() WHERE "password_hash" IS NOT NULL;');
    expect(sql).toMatch(/CREATE TABLE "email_verification_tokens"/);
    expect(sql).toMatch(/"email_verification_tokens_user_id_fkey" .* ON DELETE CASCADE/);
    // No other data is touched.
    expect(sql).not.toMatch(/\bDROP\b|\bTRUNCATE\b/i);
    expect(sql.match(/DELETE FROM/g)).toHaveLength(1);
    expect(sql.match(/^\s*UPDATE\b/gm)).toHaveLength(1);
  });
});

describe('PrismaSessionRepository (refresh tokens)', () => {
  let userId: string;
  const expiresAt = new Date('2027-01-01T00:00:00Z');
  const now = new Date('2026-12-01T00:00:00Z');

  beforeEach(async () => {
    await resetDatabase(prisma);
    userId = (await users.create(newUser)).id;
  });
  afterAll(() => prisma.$disconnect());

  it('creates a token and finds it by hash', async () => {
    const created = await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'hash-a', expiresAt });

    expect(created).toEqual({ id: expect.any(String), userId, familyId: FAMILY_A, expiresAt, usedAt: null });
    expect(await sessions.findByTokenHash('hash-a')).toEqual(created);
    expect(await sessions.findByTokenHash('hash-b')).toBeNull();
  });

  it('rotates: marks the token used and adds a successor in the family with the same expiry', async () => {
    const original = await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a', expiresAt });

    const result = await sessions.rotate('a', 'b', now);

    expect(result).toEqual({
      status: 'rotated',
      session: { id: expect.any(String), userId, familyId: FAMILY_A, expiresAt, usedAt: null },
    });
    expect(await sessions.findByTokenHash('a')).toEqual({ ...original, usedAt: now });
    expect(await prisma.session.count()).toBe(2);
  });

  it('reports a used token as reused and an unknown or expired one as invalid, writing nothing', async () => {
    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a', expiresAt });
    await sessions.create({ userId, familyId: FAMILY_B, tokenHash: 'old', expiresAt: now });
    await sessions.rotate('a', 'b', now);

    expect(await sessions.rotate('a', 'c', now)).toEqual({ status: 'reused', familyId: FAMILY_A });
    expect(await sessions.rotate('missing', 'd', now)).toEqual({ status: 'invalid' });
    expect(await sessions.rotate('old', 'e', now)).toEqual({ status: 'invalid' });
    expect((await prisma.session.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } })).map((s) => s.tokenHash)).toEqual([
      'a',
      'b',
      'old',
    ]);
  });

  it('lets only one of two concurrent rotations of a token win', async () => {
    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a', expiresAt });

    const results = await Promise.all([sessions.rotate('a', 'b1', now), sessions.rotate('a', 'b2', now)]);

    expect(results.map((result) => result.status).sort()).toEqual(['reused', 'rotated']);
    expect(await prisma.session.count()).toBe(2);
  });

  it('deletes a whole family, every token of a user, and a user\u0027s expired tokens', async () => {
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a1', expiresAt });
    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a2', expiresAt });
    await sessions.create({ userId, familyId: FAMILY_B, tokenHash: 'b1', expiresAt });

    await sessions.deleteFamily(FAMILY_A);
    expect((await prisma.session.findMany({ select: { tokenHash: true } })).map((s) => s.tokenHash)).toEqual(['b1']);

    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'expired', expiresAt: now });
    await sessions.create({ userId: other, familyId: FAMILY_B, tokenHash: 'theirs', expiresAt: now });
    await sessions.deleteExpiredForUser(userId, now);
    expect((await prisma.session.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } })).map((s) => s.tokenHash)).toEqual([
      'b1',
      'theirs',
    ]);

    await sessions.deleteByUser(userId);
    expect((await prisma.session.findMany({ select: { tokenHash: true } })).map((s) => s.tokenHash)).toEqual(['theirs']);
  });

  it('cascades a user\u0027s tokens when the user is deleted', async () => {
    await sessions.create({ userId, familyId: FAMILY_A, tokenHash: 'a', expiresAt });

    await prisma.user.delete({ where: { id: userId } });

    expect(await prisma.session.count()).toBe(0);
  });
});

describe('PrismaEmailVerificationRepository', () => {
  let userId: string;
  const now = new Date('2026-12-01T12:00:00Z');

  beforeEach(async () => {
    await resetDatabase(prisma);
    userId = (await users.create(newUser)).id;
  });
  afterAll(() => prisma.$disconnect());

  it('keeps only the newest token of a user', async () => {
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    await verifications.replaceForUser(other, 'theirs', new Date('2026-12-02T12:00:00Z'));
    await verifications.replaceForUser(userId, 'first', new Date('2026-12-02T12:00:00Z'));

    await verifications.replaceForUser(userId, 'second', new Date('2026-12-02T12:00:00Z'));

    const rows = await prisma.emailVerificationToken.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } });
    expect(rows.map((row) => row.tokenHash)).toEqual(['second', 'theirs']);
  });

  it('claims a live token once, deleting it', async () => {
    await verifications.replaceForUser(userId, 'live', new Date(now.getTime() + 1000));

    expect(await verifications.claim('live', now)).toBe(userId);
    expect(await verifications.claim('live', now)).toBeNull();
    expect(await verifications.claim('unknown', now)).toBeNull();
    expect(await prisma.emailVerificationToken.count()).toBe(0);
  });

  it('refuses an expired token and deletes it', async () => {
    await verifications.replaceForUser(userId, 'expired', now);

    expect(await verifications.claim('expired', now)).toBeNull();
    expect(await prisma.emailVerificationToken.count()).toBe(0);
  });

  it('lets only one of two concurrent claims win', async () => {
    await verifications.replaceForUser(userId, 'live', new Date(now.getTime() + 60_000));

    const results = await Promise.all([verifications.claim('live', now), verifications.claim('live', now)]);

    expect(results.filter((result) => result === userId)).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(1);
  });

  it('cascades a user\u0027s tokens when the user is deleted', async () => {
    await verifications.replaceForUser(userId, 'live', new Date(now.getTime() + 60_000));

    await prisma.user.delete({ where: { id: userId } });

    expect(await prisma.emailVerificationToken.count()).toBe(0);
  });
});

describe('PrismaEmailVerificationRepository.deleteForUser', () => {
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  it('deletes every verification token of one user only', async () => {
    const userId = (await users.create(newUser)).id;
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    const later = new Date('2026-12-02T12:00:00Z');
    await verifications.replaceForUser(other, 'theirs', later);
    await verifications.replaceForUser(userId, 'mine', later);

    await verifications.deleteForUser(userId);

    const rows = await prisma.emailVerificationToken.findMany({ select: { tokenHash: true } });
    expect(rows.map((row) => row.tokenHash)).toEqual(['theirs']);
  });
});

describe('PrismaPasswordResetRepository', () => {
  let userId: string;
  const now = new Date('2026-12-01T12:00:00Z');
  const later = new Date(now.getTime() + 60 * 60_000);

  beforeEach(async () => {
    await resetDatabase(prisma);
    userId = (await users.create(newUser)).id;
  });
  afterAll(() => prisma.$disconnect());

  it('keeps only the newest token of a user, apart from verification tokens', async () => {
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    await passwordResets.replaceForUser(other, 'theirs', later);
    await verifications.replaceForUser(userId, 'verify', later);
    await passwordResets.replaceForUser(userId, 'first', later);

    await passwordResets.replaceForUser(userId, 'second', later);

    const rows = await prisma.passwordResetToken.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } });
    expect(rows.map((row) => row.tokenHash)).toEqual(['second', 'theirs']);
    expect(await prisma.emailVerificationToken.count()).toBe(1);
  });

  it('claims a live token once, deleting it', async () => {
    await passwordResets.replaceForUser(userId, 'live', new Date(now.getTime() + 1000));

    expect(await passwordResets.claim('live', now)).toBe(userId);
    expect(await passwordResets.claim('live', now)).toBeNull();
    expect(await passwordResets.claim('unknown', now)).toBeNull();
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it('refuses an expired token and deletes it', async () => {
    await passwordResets.replaceForUser(userId, 'expired', now);

    expect(await passwordResets.claim('expired', now)).toBeNull();
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it('lets only one of two concurrent claims win', async () => {
    await passwordResets.replaceForUser(userId, 'live', later);

    const results = await Promise.all([passwordResets.claim('live', now), passwordResets.claim('live', now)]);

    expect(results.filter((result) => result === userId)).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(1);
  });

  it('deletes every reset token of one user only', async () => {
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    await passwordResets.replaceForUser(other, 'theirs', later);
    await passwordResets.replaceForUser(userId, 'mine', later);

    await passwordResets.deleteForUser(userId);

    const rows = await prisma.passwordResetToken.findMany({ select: { tokenHash: true } });
    expect(rows.map((row) => row.tokenHash)).toEqual(['theirs']);
  });

  it('cascades a user\u0027s tokens when the user is deleted', async () => {
    await passwordResets.replaceForUser(userId, 'live', later);

    await prisma.user.delete({ where: { id: userId } });

    expect(await prisma.passwordResetToken.count()).toBe(0);
  });
});

describe('password_reset_tokens migration', () => {
  it('only creates the table, its indexes, and its cascading foreign key', () => {
    const dir = new URL('../../prisma/migrations/', import.meta.url);
    const name = readdirSync(dir).find((entry) => entry.endsWith('_password_reset_tokens'));
    expect(name).toBeDefined();
    const sql = readFileSync(new URL(`${name}/migration.sql`, dir), 'utf8');
    const statements = sql
      .split(';')
      .map((statement) => statement.replace(/--.*$/gm, '').trim())
      .filter(Boolean);

    expect(statements).toHaveLength(4);
    expect(statements[0]).toMatch(/^CREATE TABLE "password_reset_tokens"/);
    expect(statements[1]).toMatch(/^CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key"/);
    expect(statements[2]).toMatch(/^CREATE INDEX "password_reset_tokens_user_id_idx"/);
    expect(statements[3]).toMatch(/^ALTER TABLE "password_reset_tokens" ADD CONSTRAINT .* ON DELETE CASCADE/);
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b|^\s*UPDATE\b/im);
  });
});
