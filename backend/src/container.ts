import type { ModuleRoute } from './app.js';
import { createNotesModule } from './modules/notes/index.js';
import { PrismaNoteRepository } from './modules/notes/infrastructure/prisma-note-repository.js';
import { createProjectsModule } from './modules/projects/index.js';
import { PrismaProjectRepository } from './modules/projects/infrastructure/prisma-project-repository.js';
import { createTasksModule } from './modules/tasks/index.js';
import { PrismaTaskRepository } from './modules/tasks/infrastructure/prisma-task-repository.js';
import { EnsureLocalUser } from './modules/users/application/ensure-local-user.js';
import { PrismaUserRepository } from './modules/users/infrastructure/prisma-user-repository.js';
import type { PrismaClient } from './shared/infrastructure/prisma.js';

/** Composition root: the only place that wires infrastructure adapters to application ports. */
export function buildContainer(prisma: PrismaClient) {
  const userRepository = new PrismaUserRepository(prisma);

  const modules: ModuleRoute[] = [
    createProjectsModule(new PrismaProjectRepository(prisma)),
    createNotesModule(new PrismaNoteRepository(prisma)),
    createTasksModule(new PrismaTaskRepository(prisma)),
  ];

  return {
    ensureLocalUser: new EnsureLocalUser(userRepository),
    modules,
  };
}
