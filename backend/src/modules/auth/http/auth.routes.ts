import { Router } from 'express';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(controller: AuthController): Router {
  const router = Router();

  router.post('/login', controller.login);
  router.post('/signup', controller.signup);
  router.post('/logout', controller.logout);
  router.get('/me', controller.me);

  return router;
}
