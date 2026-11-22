import type { ModuleRoute } from './app.js';
import { EnsureLocalUser } from './modules/users/application/ensure-local-user.js';
import { PrismaUserRepository } from './modules/users/infrastructure/prisma-user-repository.js';
import type { PrismaClient } from './shared/infrastructure/prisma.js';

/** Composition root: the only place that wires infrastructure adapters to application ports. */
export function buildContainer(prisma: PrismaClient) {
  const userRepository = new PrismaUserRepository(prisma);

  const modules: ModuleRoute[] = [];

  return {
    ensureLocalUser: new EnsureLocalUser(userRepository),
    modules,
  };
}
