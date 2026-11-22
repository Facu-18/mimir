import { defineConfig } from 'prisma/config';
import { DEFAULT_DATABASE_URL, loadEnvFile } from './src/config/env-file.js';

loadEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
  },
});
