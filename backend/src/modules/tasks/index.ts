import type { ModuleRoute } from '../../app.js';
import { createTaskUseCases } from './application/task-use-cases.js';
import type { TaskRepository } from './domain/task.js';
import { TasksController } from './http/tasks.controller.js';
import { createTasksRouter } from './http/tasks.routes.js';

export function createTasksModule(repository: TaskRepository): ModuleRoute {
  const controller = new TasksController(createTaskUseCases(repository));
  return { path: '/', router: createTasksRouter(controller) };
}
