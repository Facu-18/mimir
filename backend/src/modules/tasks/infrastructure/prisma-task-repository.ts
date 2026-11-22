import { Prisma, type Task as TaskRow } from '../../../generated/prisma/client.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { NewTask, Task, TaskChanges, TaskFilter, TaskRepository } from '../domain/task.js';

export class PrismaTaskRepository implements TaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    return (await this.prisma.project.count({ where: { id: projectId, userId } })) > 0;
  }

  async create(task: NewTask): Promise<Task> {
    const row = await this.prisma.task.create({ data: { ...task, dueDate: toDbDate(task.dueDate) } });
    return toTask(row);
  }

  async listByProject(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { projectId, project: { userId }, ...(filter.status ? { status: filter.status } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toTask);
  }

  async findById(userId: string, id: string): Promise<Task | null> {
    const row = await this.prisma.task.findFirst({ where: { id, project: { userId } } });
    return row ? toTask(row) : null;
  }

  async update(userId: string, id: string, changes: TaskChanges): Promise<Task | null> {
    const { dueDate, ...rest } = changes;
    const data: Prisma.TaskUpdateInput = { ...rest };
    if (dueDate !== undefined) data.dueDate = toDbDate(dueDate);
    try {
      return toTask(await this.prisma.task.update({ where: { id, project: { userId } }, data }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return null;
      throw error;
    }
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.task.deleteMany({ where: { id, project: { userId } } });
    return count > 0;
  }
}

/** `@db.Date` columns round-trip through a JS Date at UTC midnight. */
function toDbDate(date: string | null): Date | null {
  return date === null ? null : new Date(`${date}T00:00:00.000Z`);
}

function toTask(row: TaskRow): Task {
  return { ...row, dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null };
}
