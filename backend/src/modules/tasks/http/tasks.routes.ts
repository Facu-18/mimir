import { Router } from 'express';
import type { TasksController } from './tasks.controller.js';

/** Mounted at the API root: tasks are created and listed under their project, and listed by note. */
export function createTasksRouter(controller: TasksController): Router {
  const router = Router();

  router.get('/projects/:projectId/tasks', controller.list);
  router.post('/projects/:projectId/tasks', controller.create);
  router.get('/notes/:id/tasks', controller.listByNote);
  router.get('/tasks/:id', controller.get);
  router.patch('/tasks/:id', controller.update);
  router.delete('/tasks/:id', controller.delete);

  return router;
}
