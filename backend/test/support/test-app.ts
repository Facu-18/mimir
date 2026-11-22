import type { ModuleRoute } from '../../src/app.js';
import { createApp } from '../../src/app.js';

export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';

interface TestAppOptions {
  modules?: ModuleRoute[];
  userId?: string;
  checkDatabase?: () => Promise<void>;
}

export function createTestApp(options: TestAppOptions = {}) {
  return createApp({
    corsOrigin: 'http://localhost:3000',
    checkDatabase: options.checkDatabase ?? (async () => {}),
    resolveUserId: () => options.userId ?? TEST_USER_ID,
    modules: options.modules ?? [],
    logger: { error: () => {} },
  });
}
