import { Prisma } from '../../../generated/prisma/client.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type {
  NewProject,
  Project,
  ProjectChanges,
  ProjectListFilter,
  ProjectRepository,
} from '../domain/project.js';

export class PrismaProjectRepository implements ProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(project: NewProject): Promise<Project> {
    return this.prisma.project.create({ data: project });
  }

  listByUser(userId: string, filter: ProjectListFilter = {}): Promise<Project[]> {
    const archivedAt = filter.archived === undefined ? undefined : filter.archived ? { not: null } : null;
    return this.prisma.project.findMany({
      where: { userId, ...(archivedAt === undefined ? {} : { archivedAt }) },
      orderBy: { createdAt: 'asc' },
    });
  }

  findById(userId: string, id: string): Promise<Project | null> {
    return this.prisma.project.findFirst({ where: { id, userId } });
  }

  async update(userId: string, id: string, changes: ProjectChanges): Promise<Project | null> {
    try {
      return await this.prisma.project.update({ where: { id, userId }, data: changes });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.project.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}
