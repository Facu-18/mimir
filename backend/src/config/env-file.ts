/** Matches the credentials in the repository's docker-compose.yml. */
export const DEFAULT_DATABASE_URL = 'postgresql://mimir:mimir@localhost:5432/mimir';
export const DEFAULT_TEST_DATABASE_URL = 'postgresql://mimir:mimir@localhost:5432/mimir_test';

/** Loads `.env` when present. The file is optional: every variable has a local default. */
export function loadEnvFile(path = '.env'): void {
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
