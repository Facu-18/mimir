export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewProject {
  userId: string;
  name: string;
  description: string | null;
}

export interface ProjectChanges {
  name?: string;
  description?: string | null;
}

/** Port implemented by infrastructure. Every lookup is scoped to the owner. */
export interface ProjectRepository {
  create(project: NewProject): Promise<Project>;
  listByUser(userId: string): Promise<Project[]>;
  findById(userId: string, id: string): Promise<Project | null>;
  /** Returns null when the project does not exist or belongs to another user. */
  update(userId: string, id: string, changes: ProjectChanges): Promise<Project | null>;
  /** Returns false when the project does not exist or belongs to another user. */
  delete(userId: string, id: string): Promise<boolean>;
}
