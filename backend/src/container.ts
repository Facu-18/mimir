import type { ModuleRoute } from './app.js';
import type { Env } from './config/env.js';
import { createAiModule } from './modules/ai/index.js';
import { AnthropicProvider } from './modules/ai/infrastructure/anthropic-provider.js';
import { PrismaAnalysisRepository } from './modules/ai/infrastructure/prisma-analysis-repository.js';
import { createNotesModule } from './modules/notes/index.js';
import { PrismaNoteRepository } from './modules/notes/infrastructure/prisma-note-repository.js';
import { createProjectsModule } from './modules/projects/index.js';
import { PrismaProjectRepository } from './modules/projects/infrastructure/prisma-project-repository.js';
import { createSuggestionsModule } from './modules/suggestions/index.js';
import { PrismaSuggestionRepository } from './modules/suggestions/infrastructure/prisma-suggestion-repository.js';
import { createTasksModule } from './modules/tasks/index.js';
import { PrismaTaskRepository } from './modules/tasks/infrastructure/prisma-task-repository.js';
import { EnsureLocalUser } from './modules/users/application/ensure-local-user.js';
import { PrismaUserRepository } from './modules/users/infrastructure/prisma-user-repository.js';
import type { PrismaClient } from './shared/infrastructure/prisma.js';

/** Composition root: the only place that wires infrastructure adapters to application ports. */
export function buildContainer(prisma: PrismaClient, env: Env) {
  const userRepository = new PrismaUserRepository(prisma);

  const provider = new AnthropicProvider({
    model: env.AI_MODEL,
    pricing: { inputPerMTok: env.AI_INPUT_PRICE_PER_MTOK, outputPerMTok: env.AI_OUTPUT_PRICE_PER_MTOK },
  });

  const modules: ModuleRoute[] = [
    createProjectsModule(new PrismaProjectRepository(prisma)),
    createNotesModule(new PrismaNoteRepository(prisma)),
    createTasksModule(new PrismaTaskRepository(prisma)),
    createAiModule({ analyses: new PrismaAnalysisRepository(prisma), provider }),
    createSuggestionsModule(new PrismaSuggestionRepository(prisma)),
  ];

  return {
    ensureLocalUser: new EnsureLocalUser(userRepository),
    modules,
  };
}
