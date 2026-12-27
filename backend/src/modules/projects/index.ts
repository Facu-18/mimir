import type { ModuleRoute } from '../../app.js';
import { createProjectUseCases } from './application/project-use-cases.js';
import type { ProjectRepository } from './domain/project.js';
import { ProjectsController } from './http/projects.controller.js';
import { createProjectsRouter } from './http/projects.routes.js';

/** Builds the Projects module around any ProjectRepository adapter. */
export function createProjectsModule(repository: ProjectRepository): ModuleRoute {
  const controller = new ProjectsController(createProjectUseCases(repository));
  return { path: '/projects', router: createProjectsRouter(controller) };
}
