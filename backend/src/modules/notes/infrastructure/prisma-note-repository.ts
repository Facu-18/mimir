import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { ContentSave, Note, NoteRepository, ResetResult, SaveContentResult } from '../domain/note.js';

export class PrismaNoteRepository implements NoteRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    const count = await this.prisma.project.count({ where: { id: projectId, userId } });
    return count > 0;
  }

  create(
    projectId: string,
    initial: { content: string; contentHash: string } | null,
    title: string | null = null,
  ): Promise<Note> {
    if (!initial) return this.prisma.note.create({ data: { projectId, title } });
    return this.prisma.note.create({
      data: {
        projectId,
        title,
        content: initial.content,
        revision: 1,
        revisions: { create: { revision: 1, contentHash: initial.contentHash } },
      },
    });
  }

  listByProject(userId: string, projectId: string): Promise<Note[]> {
    return this.prisma.note.findMany({
      where: { projectId, project: { userId } },
      orderBy: { createdAt: 'asc' },
    });
  }

  findById(userId: string, id: string): Promise<Note | null> {
    return this.prisma.note.findFirst({ where: { id, project: { userId } } });
  }

  saveContent(userId: string, id: string, save: ContentSave): Promise<SaveContentResult> {
    return this.prisma.$transaction(async (tx) => {
      // Compare-and-set on the revision. A concurrent save that already committed
      // makes this match zero rows, because Postgres re-checks the WHERE after the row lock.
      const { count } = await tx.note.updateMany({
        where: { id, revision: save.baseRevision, project: { userId } },
        data: { content: save.content, revision: { increment: 1 } },
      });

      if (count === 0) {
        const current = await tx.note.findFirst({ where: { id, project: { userId } }, select: { revision: true } });
        return current ? { status: 'conflict', currentRevision: current.revision } : { status: 'not_found' };
      }

      await tx.noteRevision.create({
        data: { noteId: id, revision: save.baseRevision + 1, contentHash: save.contentHash },
      });
      const note = await tx.note.findUniqueOrThrow({ where: { id } });
      return { status: 'saved', note };
    });
  }

  async rename(userId: string, id: string, title: string | null): Promise<Note | null> {
    const { count } = await this.prisma.note.updateMany({ where: { id, project: { userId } }, data: { title } });
    if (count === 0) return null;
    return this.prisma.note.findFirst({ where: { id, project: { userId } } });
  }

  reset(userId: string, id: string, save: ContentSave): Promise<ResetResult> {
    return this.prisma.$transaction(async (tx) => {
      // Same compare-and-set as a save. Moving the revision also makes any analysis still running
      // on the old text end DISCARDED, because its apply re-checks the revision under a row lock.
      const revision = save.baseRevision + 1;
      const { count } = await tx.note.updateMany({
        where: { id, revision: save.baseRevision, project: { userId } },
        data: { content: save.content, revision, lastAnalyzedRevision: revision },
      });
      if (count === 0) {
        const current = await tx.note.findFirst({ where: { id, project: { userId } }, select: { revision: true } });
        return current ? { status: 'conflict', currentRevision: current.revision } : { status: 'not_found' };
      }
      await tx.noteRevision.create({ data: { noteId: id, revision, contentHash: save.contentHash } });

      // Deleting a task cascades to its links and suggestions; the idea it became keeps no pointer.
      const { count: deletedTasks } = await tx.task.deleteMany({
        where: { noteLinks: { some: { noteId: id }, every: { noteId: id } } },
      });
      await tx.noteTaskLink.deleteMany({ where: { noteId: id } });
      await tx.taskSuggestion.deleteMany({ where: { noteId: id } });
      await tx.idea.deleteMany({ where: { noteId: id } });
      const note = await tx.note.findUniqueOrThrow({ where: { id } });
      return { status: 'reset', note, deletedTasks };
    });
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.note.deleteMany({ where: { id, project: { userId } } });
    return count > 0;
  }
}
