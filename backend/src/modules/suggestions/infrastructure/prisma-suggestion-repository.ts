import { z } from 'zod';
import type { Prisma } from '../../../generated/prisma/client.js';
import { toDbDate } from '../../../shared/infrastructure/calendar-date.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { ResolveResult, SuggestedChanges, Suggestion, SuggestionRepository, SuggestionStatus } from '../domain/suggestion.js';

/** Stored JSON is validated before it touches a task, whatever wrote it. */
const storedChanges = z
  .object({
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    dueDate: z.iso.date().optional(),
    dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  })
  .strict();

const withTask = { task: { select: { title: true } } } as const;
type SuggestionRow = Prisma.TaskSuggestionGetPayload<{ include: typeof withTask }>;

export class PrismaSuggestionRepository implements SuggestionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async noteExists(userId: string, noteId: string): Promise<boolean> {
    return (await this.prisma.note.count({ where: { id: noteId, project: { userId } } })) > 0;
  }

  async listByNote(userId: string, noteId: string, status: SuggestionStatus): Promise<Suggestion[]> {
    const rows = await this.prisma.taskSuggestion.findMany({
      where: { noteId, status, note: { project: { userId } } },
      include: withTask,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toSuggestion);
  }

  resolve(userId: string, id: string, decision: 'ACCEPTED' | 'REJECTED'): Promise<ResolveResult> {
    return this.prisma.$transaction(async (tx) => {
      const owned = { id, note: { project: { userId } } };
      // Claim it: of two concurrent decisions on the same suggestion, only one matches PENDING.
      const { count } = await tx.taskSuggestion.updateMany({
        where: { ...owned, status: 'PENDING' },
        data: { status: decision, resolvedAt: new Date() },
      });
      if (count === 0) {
        const exists = await tx.taskSuggestion.count({ where: owned });
        return exists ? { status: 'already_resolved' } : { status: 'not_found' };
      }

      const suggestion = await tx.taskSuggestion.findUniqueOrThrow({ where: { id }, include: withTask });
      if (decision === 'ACCEPTED' && suggestion.taskId) {
        if (suggestion.kind === 'UPDATE') {
          const changes = storedChanges.parse(suggestion.changes ?? {});
          const data: Prisma.TaskUpdateInput = {};
          if (changes.title !== undefined) data.title = changes.title;
          if (changes.description !== undefined) data.description = changes.description;
          if (changes.dueDate !== undefined) data.dueDate = toDbDate(changes.dueDate);
          if (changes.dueTime !== undefined) data.dueTime = changes.dueTime;
          if (changes.priority !== undefined) data.priority = changes.priority;
          await tx.task.update({ where: { id: suggestion.taskId }, data });
        } else if (suggestion.kind === 'UNLINK') {
          // Only the link goes away; the task itself is never deleted automatically.
          await tx.noteTaskLink.deleteMany({ where: { noteId: suggestion.noteId, taskId: suggestion.taskId } });
        }
      }

      const resolved = await tx.taskSuggestion.findUniqueOrThrow({ where: { id }, include: withTask });
      return { status: 'resolved', suggestion: toSuggestion(resolved) };
    });
  }
}

function toSuggestion(row: SuggestionRow): Suggestion {
  return {
    id: row.id,
    noteId: row.noteId,
    taskId: row.taskId,
    taskTitle: row.task?.title ?? null,
    kind: row.kind,
    changes: (row.changes as SuggestedChanges | null) ?? null,
    reason: row.reason,
    sourceExcerpt: row.sourceExcerpt,
    status: row.status,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  };
}
