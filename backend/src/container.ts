import type { ModuleRoute } from './app.js';
import { type Env, machineTimeZone } from './config/env.js';
import { createAiModule } from './modules/ai/index.js';
import { createAuthModule } from './modules/auth/index.js';
import { PrismaSessionRepository } from './modules/auth/infrastructure/prisma-session-repository.js';
import { ScryptPasswordHasher } from './modules/auth/infrastructure/scrypt-password-hasher.js';
import type { AiProvider } from './modules/ai/domain/ai-provider.js';
import { AnthropicProvider } from './modules/ai/infrastructure/anthropic-provider.js';
import { LmStudioProvider } from './modules/ai/infrastructure/lmstudio-provider.js';
import { PrismaAnalysisRepository } from './modules/ai/infrastructure/prisma-analysis-repository.js';
import { createIdeasModule } from './modules/ideas/index.js';
import { PrismaIdeaRepository } from './modules/ideas/infrastructure/prisma-idea-repository.js';
import { createNotesModule } from './modules/notes/index.js';
import { PrismaNoteRepository } from './modules/notes/infrastructure/prisma-note-repository.js';
import { createProjectsModule } from './modules/projects/index.js';
import { PrismaProjectRepository } from './modules/projects/infrastructure/prisma-project-repository.js';
import { createSuggestionsModule } from './modules/suggestions/index.js';
import { PrismaSuggestionRepository } from './modules/suggestions/infrastructure/prisma-suggestion-repository.js';
import { createTasksModule } from './modules/tasks/index.js';
import { PrismaTaskRepository } from './modules/tasks/infrastructure/prisma-task-repository.js';
import { PrismaUserRepository } from './modules/users/infrastructure/prisma-user-repository.js';
import type { PrismaClient } from './shared/infrastructure/prisma.js';

/** Composition root: the only place that wires infrastructure adapters to application ports. */
export function buildContainer(prisma: PrismaClient, env: Env) {
  const auth = createAuthModule({
    users: new PrismaUserRepository(prisma),
    sessions: new PrismaSessionRepository(prisma),
    hasher: new ScryptPasswordHasher(),
    config: {
      signupEnabled: env.SIGNUP_ENABLED,
      cookieSecure: env.COOKIE_SECURE,
      sessionTtlDays: env.SESSION_TTL_DAYS,
      defaultTimezone: machineTimeZone(),
    },
  });

  const provider = createAiProvider(env);

  const modules: ModuleRoute[] = [
    createProjectsModule(new PrismaProjectRepository(prisma)),
    createNotesModule(new PrismaNoteRepository(prisma)),
    createTasksModule(new PrismaTaskRepository(prisma)),
    createAiModule({ analyses: new PrismaAnalysisRepository(prisma), provider }),
    createSuggestionsModule(new PrismaSuggestionRepository(prisma)),
    createIdeasModule(new PrismaIdeaRepository(prisma)),
  ];

  return { auth, modules };
}

/** Picks the model adapter from AI_PROVIDER. Both implement the same AiProvider port. */
export function createAiProvider(env: Env): AiProvider {
  const pricing = { inputPerMTok: env.AI_INPUT_PRICE_PER_MTOK, outputPerMTok: env.AI_OUTPUT_PRICE_PER_MTOK };
  switch (env.AI_PROVIDER) {
    case 'anthropic':
      return new AnthropicProvider({ model: env.AI_MODEL, pricing });
    case 'lmstudio':
      return new LmStudioProvider({
        baseUrl: env.LMSTUDIO_BASE_URL,
        model: env.AI_MODEL,
        pricing,
        timeoutMs: env.AI_TIMEOUT_MS,
      });
  }
}
