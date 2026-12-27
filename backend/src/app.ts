import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import { type DatabaseCheck, createHealthRouter } from './modules/health/health.routes.js';
import { currentUser } from './shared/http/current-user.js';
import { createErrorHandler, notFoundHandler } from './shared/http/error-handler.js';

export interface ModuleRoute {
  /** Mount path under `/api`, for example `/projects`. */
  path: string;
  router: Router;
}

export interface AppDependencies {
  corsOrigin: string;
  checkDatabase: DatabaseCheck;
  resolveUserId: () => string;
  modules: ModuleRoute[];
  logger?: Pick<Console, 'error'>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/health', createHealthRouter(deps.checkDatabase));

  const api = express.Router();
  api.use(currentUser(deps.resolveUserId));
  for (const module of deps.modules) api.use(module.path, module.router);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
