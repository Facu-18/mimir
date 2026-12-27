import { randomUUID } from 'node:crypto';
import type {
  NewProject,
  Project,
  ProjectChanges,
  ProjectListFilter,
  ProjectRepository,
} from '../../src/modules/projects/domain/project.js';

/** Test double with the same owner-scoping contract as the Prisma adapter. */
export class InMemoryProjectRepository implements ProjectRepository {
  private readonly projects = new Map<string, Project>();
  private clock = Date.parse('2026-01-01T00:00:00.000Z');

  async create(input: NewProject): Promise<Project> {
    const now = this.tick();
    const project: Project = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      description: input.description,
      emoji: input.emoji ?? null,
      isFavorite: input.isFavorite ?? false,
      archivedAt: input.archivedAt ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.projects.set(project.id, project);
    return { ...project };
  }

  async listByUser(userId: string, filter: ProjectListFilter = {}): Promise<Project[]> {
    return [...this.projects.values()]
      .filter((p) => p.userId === userId)
      .filter((p) => filter.archived === undefined || (p.archivedAt !== null) === filter.archived)
      .map((p) => ({ ...p }));
  }

  async findById(userId: string, id: string): Promise<Project | null> {
    const project = this.projects.get(id);
    return project && project.userId === userId ? { ...project } : null;
  }

  async update(userId: string, id: string, changes: ProjectChanges): Promise<Project | null> {
    const current = await this.findById(userId, id);
    if (!current) return null;
    const updated: Project = { ...current, ...changes, updatedAt: this.tick() };
    this.projects.set(id, updated);
    return { ...updated };
  }

  async delete(userId: string, id: string): Promise<boolean> {
    if (!(await this.findById(userId, id))) return false;
    return this.projects.delete(id);
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }
}
