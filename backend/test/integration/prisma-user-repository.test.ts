import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaSessionRepository } from '../../src/modules/auth/infrastructure/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/modules/users/infrastructure/prisma-user-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const users = new PrismaUserRepository(prisma);
const sessions = new PrismaSessionRepository(prisma);
const newUser = { name: 'Me', email: 'me@mimir.dev', timezone: 'America/Argentina/Buenos_Aires', passwordHash: 'scrypt$x' };

describe('PrismaUserRepository', () => {
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  it('creates a user and finds it by id and, with its hash, by email', async () => {
    const created = await users.create(newUser);

    expect(created).toEqual({ id: expect.any(String), name: 'Me', email: 'me@mimir.dev', timezone: newUser.timezone });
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

  it('keeps a user created before the auth migration, with a null password hash', async () => {
    // The pre-migration column set: no password_hash at all.
    await prisma.$executeRaw`INSERT INTO users (id, name, email, updated_at) VALUES ('00000000-0000-4000-8000-000000000001', 'Local user', 'local@mimir.dev', now())`;
    await prisma.project.create({ data: { userId: '00000000-0000-4000-8000-000000000001', name: 'Old project' } });

    const credentials = await users.findCredentialsByEmail('local@mimir.dev');

    expect(credentials).toEqual({
      user: { id: '00000000-0000-4000-8000-000000000001', name: 'Local user', email: 'local@mimir.dev', timezone: 'UTC' },
      passwordHash: null,
    });
    await users.updateByEmail('local@mimir.dev', 'scrypt$new', {});
    expect(await prisma.project.count({ where: { userId: '00000000-0000-4000-8000-000000000001' } })).toBe(1);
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

describe('PrismaSessionRepository', () => {
  let userId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    userId = (await users.create(newUser)).id;
  });
  afterAll(() => prisma.$disconnect());

  it('creates a session and finds it by token hash', async () => {
    const expiresAt = new Date('2027-01-01T00:00:00Z');

    const created = await sessions.create({ userId, tokenHash: 'hash-a', expiresAt });

    expect(created).toEqual({ id: expect.any(String), userId, expiresAt });
    expect(await sessions.findByTokenHash('hash-a')).toEqual(created);
    expect(await sessions.findByTokenHash('hash-b')).toBeNull();
  });

  it('deletes by token hash, by id, and by user, ignoring missing rows', async () => {
    const expiresAt = new Date('2027-01-01T00:00:00Z');
    await sessions.create({ userId, tokenHash: 'a', expiresAt });
    const b = await sessions.create({ userId, tokenHash: 'b', expiresAt });

    await sessions.deleteByTokenHash('a');
    await sessions.deleteByTokenHash('a');
    expect(await sessions.findByTokenHash('a')).toBeNull();
    await sessions.deleteById(b.id);
    expect(await prisma.session.count()).toBe(0);

    await sessions.create({ userId, tokenHash: 'c', expiresAt });
    await sessions.create({ userId, tokenHash: 'd', expiresAt });
    await sessions.deleteByUser(userId);
    expect(await prisma.session.count()).toBe(0);
  });

  it('deletes only the user\x27s expired sessions', async () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const other = (await users.create({ ...newUser, email: 'other@mimir.dev' })).id;
    await sessions.create({ userId, tokenHash: 'expired', expiresAt: now });
    await sessions.create({ userId, tokenHash: 'live', expiresAt: new Date('2026-12-02T00:00:00Z') });
    await sessions.create({ userId: other, tokenHash: 'theirs', expiresAt: now });

    await sessions.deleteExpiredForUser(userId, now);

    expect((await prisma.session.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } })).map((s) => s.tokenHash)).toEqual([
      'live',
      'theirs',
    ]);
  });

  it('cascades a user\x27s sessions when the user is deleted', async () => {
    await sessions.create({ userId, tokenHash: 'a', expiresAt: new Date('2027-01-01T00:00:00Z') });

    await prisma.user.delete({ where: { id: userId } });

    expect(await prisma.session.count()).toBe(0);
  });
});
