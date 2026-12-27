import { Router } from 'express';
import type { ModuleRoute } from '../../app.js';
import { createIdeaUseCases } from './application/idea-use-cases.js';
import type { IdeaRepository } from './domain/idea.js';
import { IdeasController } from './http/ideas.controller.js';

export function createIdeasModule(repository: IdeaRepository): ModuleRoute {
  const controller = new IdeasController(createIdeaUseCases(repository));
  const router = Router();
  router.get('/notes/:noteId/ideas', controller.list);
  router.post('/ideas/:id/convert', controller.convert);
  router.post('/ideas/:id/dismiss', controller.dismiss);
  return { path: '/', router };
}
