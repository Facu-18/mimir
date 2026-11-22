import { z } from 'zod';
import { DEFAULT_DATABASE_URL } from './env-file.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url().default(DEFAULT_DATABASE_URL),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  LOCAL_USER_EMAIL: z.email().default('local@mimir.dev'),
  LOCAL_USER_NAME: z.string().min(1).default('Local user'),
  LOCAL_USER_TIMEZONE: z.string().min(1).default('UTC'),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
