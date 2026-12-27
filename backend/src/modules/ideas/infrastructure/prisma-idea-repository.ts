import type { Idea as IdeaRow } from '../../../generated/prisma/client.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import { createTask } from '../../tasks/infrastructure/prisma-task-repository.js';
import { type ConvertResult, type DismissResult, type Idea, type IdeaRepository, type IdeaStatus, taskFromIdea } from '../domain/idea.js';

export class PrismaIdeaRepository implements IdeaRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async noteExists(userId: string, noteId: string): Promise<boolean> {
    return (await this.prisma.note.count({ where: { id: noteId, project: { userId } } })) > 0;
  }

  async listByNote(userId: string, noteId: string, status: IdeaStatus): Promise<Idea[]> {
    const rows = await this.prisma.idea.findMany({
      where: { noteId, status, note: { project: { userId } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toIdea);
  }

  convert(userId: string, id: string): Promise<ConvertResult> {
    return this.prisma.$transaction(async (tx) => {
      const owned = { id, note: { project: { userId } } };
      // Claim it: of two concurrent decisions on the same idea, only one matches KEPT.
      const { count } = await tx.idea.updateMany({ where: { ...owned, status: 'KEPT' }, data: { status: 'CONVERTED' } });
      if (count === 0) return (await tx.idea.count({ where: owned })) ? { status: 'already_resolved' } : { status: 'not_found' };

      const idea = await tx.idea.findUniqueOrThrow({ where: { id }, include: { note: { select: { projectId: true } } } });
      const task = await createTask(tx, taskFromIdea(idea, idea.note.projectId), {
        noteId: idea.noteId,
        sourceExcerpt: idea.sourceExcerpt,
      });
      const converted = await tx.idea.update({ where: { id }, data: { taskId: task.id } });
      return { status: 'converted', idea: toIdea(converted), task };
    });
  }

  dismiss(userId: string, id: string): Promise<DismissResult> {
    return this.prisma.$transaction(async (tx) => {
      const owned = { id, note: { project: { userId } } };
      const { count } = await tx.idea.updateMany({ where: { ...owned, status: 'KEPT' }, data: { status: 'DISMISSED' } });
      if (count === 0) return (await tx.idea.count({ where: owned })) ? { status: 'already_resolved' } : { status: 'not_found' };
      return { status: 'dismissed', idea: toIdea(await tx.idea.findUniqueOrThrow({ where: { id } })) };
    });
  }
}

function toIdea(row: IdeaRow): Idea {
  return {
    id: row.id,
    noteId: row.noteId,
    text: row.text,
    sourceExcerpt: row.sourceExcerpt,
    status: row.status,
    taskId: row.taskId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
