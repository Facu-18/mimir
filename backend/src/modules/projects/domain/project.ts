export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  /** One emoji shown next to the project name; null when none was chosen. */
  emoji: string | null;
  isFavorite: boolean;
  /** When the project was archived; null while it is active. */
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewProject {
  userId: string;
  name: string;
  description: string | null;
  /** Defaults to null. */
  emoji?: string | null;
  /** Defaults to false. */
  isFavorite?: boolean;
  /** Defaults to null (active). */
  archivedAt?: Date | null;
}

export interface ProjectChanges {
  name?: string;
  description?: string | null;
  emoji?: string | null;
  isFavorite?: boolean;
  archivedAt?: Date | null;
}

export interface ProjectListFilter {
  /** true lists only archived projects, false only active ones; absent lists all. */
  archived?: boolean;
}

/** Port implemented by infrastructure. Every lookup is scoped to the owner. */
export interface ProjectRepository {
  create(project: NewProject): Promise<Project>;
  listByUser(userId: string, filter?: ProjectListFilter): Promise<Project[]>;
  findById(userId: string, id: string): Promise<Project | null>;
  /** Returns null when the project does not exist or belongs to another user. */
  update(userId: string, id: string, changes: ProjectChanges): Promise<Project | null>;
  /** Returns false when the project does not exist or belongs to another user. */
  delete(userId: string, id: string): Promise<boolean>;
}
