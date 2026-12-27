import { DEFAULT_TEST_DATABASE_URL } from '../../src/config/env-file.js';
import { createPrismaClient } from '../../src/shared/infrastructure/prisma.js';

export function createTestPrisma() {
  return createPrismaClient(process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL);
}

/** Empties every table; users cascade to projects, notes, tasks, and their children. */
export async function resetDatabase(prisma: ReturnType<typeof createTestPrisma>): Promise<void> {
  await prisma.$executeRaw`TRUNCATE TABLE users RESTART IDENTITY CASCADE`;
}
