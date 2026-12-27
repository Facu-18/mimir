import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaUserRepository } from '../../src/modules/users/infrastructure/prisma-user-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const users = new PrismaUserRepository(prisma);
const profile = { name: 'Local user', email: 'local@mimir.dev', timezone: 'America/Argentina/Buenos_Aires' };

describe('PrismaUserRepository', () => {
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  it('creates the user the first time', async () => {
    const user = await users.findOrCreateByEmail(profile);

    expect(user).toMatchObject(profile);
    expect(await prisma.user.count()).toBe(1);
  });

  it('returns the same user on later calls without overwriting it', async () => {
    const first = await users.findOrCreateByEmail(profile);
    await prisma.user.update({ where: { id: first.id }, data: { name: 'Edited name' } });

    const second = await users.findOrCreateByEmail(profile);

    expect(second.id).toBe(first.id);
    expect(second.name).toBe('Edited name');
    expect(await prisma.user.count()).toBe(1);
  });

  it('syncs the stored time zone to the configured one on later calls', async () => {
    const first = await users.findOrCreateByEmail({ ...profile, timezone: 'UTC' });

    const second = await users.findOrCreateByEmail(profile);

    expect(second.id).toBe(first.id);
    expect(second.timezone).toBe(profile.timezone);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: first.id } })).timezone).toBe(profile.timezone);
  });
});
