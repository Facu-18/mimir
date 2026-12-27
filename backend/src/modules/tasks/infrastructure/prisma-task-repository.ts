import { Prisma } from '../../../generated/prisma/client.js';
import { fromDbDate, toDbDate } from '../../../shared/infrastructure/calendar-date.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { NewTask, Task, TaskChanges, TaskFilter, TaskLink, TaskRepository } from '../domain/task.js';

/** Loads each task's note links in the same query, oldest first. */
const withLinks = {
  noteLinks: {
    select: { noteId: true, sourceExcerpt: true },
    orderBy: [{ createdAt: 'asc' }, { noteId: 'asc' }],
  },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof withLinks }>;

export class PrismaTaskRepository implements TaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    return (await this.prisma.project.count({ where: { id: projectId, userId } })) > 0;
  }

  async noteExists(userId: string, noteId: string): Promise<boolean> {
    return (await this.prisma.note.count({ where: { id: noteId, project: { userId } } })) > 0;
  }

  create(task: NewTask): Promise<Task> {
    return createTask(this.prisma, task);
  }

  async listByProject(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { projectId, project: { userId }, ...(filter.status ? { status: filter.status } : {}) },
      orderBy: { createdAt: 'asc' },
      include: withLinks,
    });
    return rows.map(toTask);
  }

  async listByNote(userId: string, noteId: string): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { project: { userId }, noteLinks: { some: { noteId } } },
      orderBy: { createdAt: 'asc' },
      include: withLinks,
    });
    return rows.map(toTask);
  }

  async findById(userId: string, id: string): Promise<Task | null> {
    const row = await this.prisma.task.findFirst({ where: { id, project: { userId } }, include: withLinks });
    return row ? toTask(row) : null;
  }

  async update(userId: string, id: string, changes: TaskChanges): Promise<Task | null> {
    const { dueDate, ...rest } = changes;
    const data: Prisma.TaskUpdateInput = { ...rest };
    if (dueDate !== undefined) data.dueDate = toDbDate(dueDate);
    try {
      return toTask(await this.prisma.task.update({ where: { id, project: { userId } }, data, include: withLinks }));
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

/**
 * Creates a task, optionally linked to a note, with the client or transaction given.
 * Shared with other modules (converting an idea) so every task is written the same way.
 */
export async function createTask(db: Prisma.TransactionClient, task: NewTask, link?: TaskLink): Promise<Task> {
  const row = await db.task.create({
    data: {
      ...task,
      dueDate: toDbDate(task.dueDate),
      ...(link ? { noteLinks: { create: { noteId: link.noteId, sourceExcerpt: link.sourceExcerpt } } } : {}),
    },
    include: withLinks,
  });
  return toTask(row);
}

function toTask({ noteLinks, ...row }: TaskRow): Task {
  return { ...row, dueDate: fromDbDate(row.dueDate), links: noteLinks };
}
