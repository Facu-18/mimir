import { execSync } from 'node:child_process';
import { DEFAULT_TEST_DATABASE_URL, loadEnvFile } from '../../src/config/env-file.js';

/** Applies migrations to the test database once before the integration suite. */
export default function setup(): void {
  loadEnvFile();
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  process.env.DATABASE_URL = url;
  execSync('pnpm exec prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: url } });
}
