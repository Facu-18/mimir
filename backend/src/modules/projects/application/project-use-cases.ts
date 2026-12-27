import { NotFoundError } from '../../../shared/domain/errors.js';
import type {
  NewProject,
  Project,
  ProjectChanges,
  ProjectListFilter,
  ProjectRepository,
} from '../domain/project.js';

/** Clients archive with a flag; the archive time is set here, not by the client. */
export interface ArchiveFlag {
  /** true archives now, false unarchives; absent leaves the archive state as is. */
  archived?: boolean | undefined;
}

export type CreateProjectInput = Omit<NewProject, 'archivedAt'> & ArchiveFlag;
export type UpdateProjectInput = Omit<ProjectChanges, 'archivedAt'> & ArchiveFlag;

function withArchiveTime<T extends ArchiveFlag>(input: T): Omit<T, 'archived'> & { archivedAt?: Date | null } {
  const { archived, ...rest } = input;
  if (archived === undefined) return rest;
  return { ...rest, archivedAt: archived ? new Date() : null };
}

export class CreateProject {
  constructor(private readonly projects: ProjectRepository) {}

  execute(input: CreateProjectInput): Promise<Project> {
    return this.projects.create(withArchiveTime(input));
  }
}

export class ListProjects {
  constructor(private readonly projects: ProjectRepository) {}

  execute(userId: string, filter: ProjectListFilter = {}): Promise<Project[]> {
    return this.projects.listByUser(userId, filter);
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

  async execute(userId: string, id: string, changes: UpdateProjectInput): Promise<Project> {
    const project = await this.projects.update(userId, id, withArchiveTime(changes));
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
