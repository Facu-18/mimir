import { Router } from 'express';
import type { NotesController } from './notes.controller.js';

/** Mounted at the API root: notes are created and listed under their project. */
export function createNotesRouter(controller: NotesController): Router {
  const router = Router();

  router.get('/projects/:projectId/notes', controller.list);
  router.post('/projects/:projectId/notes', controller.create);
  router.get('/notes/:id', controller.get);
  router.patch('/notes/:id', controller.rename);
  router.put('/notes/:id/content', controller.saveContent);
  router.post('/notes/:id/reset', controller.reset);
  router.delete('/notes/:id', controller.delete);

  return router;
}
