import type { ModuleRoute } from './app.js';
import { createProjectsModule } from './modules/projects/index.js';
import { PrismaProjectRepository } from './modules/projects/infrastructure/prisma-project-repository.js';
import { EnsureLocalUser } from './modules/users/application/ensure-local-user.js';
import { PrismaUserRepository } from './modules/users/infrastructure/prisma-user-repository.js';
import type { PrismaClient } from './shared/infrastructure/prisma.js';

/** Composition root: the only place that wires infrastructure adapters to application ports. */
export function buildContainer(prisma: PrismaClient) {
  const userRepository = new PrismaUserRepository(prisma);

  const modules: ModuleRoute[] = [createProjectsModule(new PrismaProjectRepository(prisma))];

  return {
    ensureLocalUser: new EnsureLocalUser(userRepository),
    modules,
  };
}
