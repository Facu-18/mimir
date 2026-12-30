import { createApp } from './app.js';
import { parseEnv } from './config/env.js';
import { loadEnvFile } from './config/env-file.js';
import { buildContainer } from './container.js';
import { createPrismaClient } from './shared/infrastructure/prisma.js';

async function main(): Promise<void> {
  loadEnvFile();
  const env = parseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);
  const container = buildContainer(prisma, env);

  const app = createApp({
    corsOrigin: env.CORS_ORIGIN,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    authenticate: container.auth.authenticate,
    publicModules: [container.auth.route],
    modules: container.modules,
    trustProxy: env.TRUST_PROXY,
  });

  const server = app.listen(env.PORT, () => {
    console.log(`Mimir API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
