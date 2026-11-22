import { NotFoundError } from '../../../shared/domain/errors.js';
import type { NewProject, Project, ProjectChanges, ProjectRepository } from '../domain/project.js';

export class CreateProject {
  constructor(private readonly projects: ProjectRepository) {}

  execute(input: NewProject): Promise<Project> {
    return this.projects.create(input);
  }
}

export class ListProjects {
  constructor(private readonly projects: ProjectRepository) {}

  execute(userId: string): Promise<Project[]> {
    return this.projects.listByUser(userId);
  }
}

export class GetProject {
  constructor(private readonly projects: ProjectRepository) {}

  async execute(userId: string, id: string): Promise<Project> {
    const project = await this.projects.findById(userId, id);
    if (!project) throw new NotFoundError('Project', id);
    return project;
  }
}

export class UpdateProject {
  constructor(private readonly projects: ProjectRepository) {}

  async execute(userId: string, id: string, changes: ProjectChanges): Promise<Project> {
    const project = await this.projects.update(userId, id, changes);
    if (!project) throw new NotFoundError('Project', id);
    return project;
  }
}

export class DeleteProject {
  constructor(private readonly projects: ProjectRepository) {}

  /** Deleting a project also deletes its notes and tasks (database cascade). */
  async execute(userId: string, id: string): Promise<void> {
    const deleted = await this.projects.delete(userId, id);
    if (!deleted) throw new NotFoundError('Project', id);
  }
}

export interface ProjectUseCases {
  create: CreateProject;
  list: ListProjects;
  get: GetProject;
  update: UpdateProject;
  delete: DeleteProject;
}

export function createProjectUseCases(projects: ProjectRepository): ProjectUseCases {
  return {
    create: new CreateProject(projects),
    list: new ListProjects(projects),
    get: new GetProject(projects),
    update: new UpdateProject(projects),
    delete: new DeleteProject(projects),
  };
}
