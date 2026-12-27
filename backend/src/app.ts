import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import { type DatabaseCheck, createHealthRouter } from './modules/health/health.routes.js';
import { type Authenticate, currentUser } from './shared/http/current-user.js';
import { createErrorHandler, notFoundHandler } from './shared/http/error-handler.js';

export interface ModuleRoute {
  /** Mount path under `/api`, for example `/projects`. */
  path: string;
  router: Router;
}

export interface AppDependencies {
  corsOrigin: string;
  checkDatabase: DatabaseCheck;
  /** Resolves the signed-in user from the request; every module route requires one. */
  authenticate: Authenticate;
  /** Routes under `/api` that run before authentication, such as `/auth`. */
  publicModules?: ModuleRoute[];
  modules: ModuleRoute[];
  /** Express "trust proxy" setting, so `req.ip` is the client behind a reverse proxy. */
  trustProxy?: boolean | number | string;
  logger?: Pick<Console, 'error'>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', deps.trustProxy ?? false);
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/health', createHealthRouter(deps.checkDatabase));

  const api = express.Router();
  for (const module of deps.publicModules ?? []) api.use(module.path, module.router);
  api.use(currentUser(deps.authenticate));
  for (const module of deps.modules) api.use(module.path, module.router);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
