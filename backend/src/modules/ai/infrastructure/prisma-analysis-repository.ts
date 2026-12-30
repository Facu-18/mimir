import { Prisma, type Task as TaskRow } from '../../../generated/prisma/client.js';
import { fromDbDate, toDbDate } from '../../../shared/infrastructure/calendar-date.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type {
  AnalysisContext,
  AnalysisPlan,
  AnalysisRepository,
  ApplyOutcome,
  ContextTask,
  PendingSuggestion,
  RunMetrics,
  RunStart,
  TaskFieldChanges,
} from '../domain/analysis.js';

const MAX_OTHER_TASKS = 200;

export class PrismaAnalysisRepository implements AnalysisRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async loadContext(userId: string, noteId: string): Promise<AnalysisContext | null> {
    const note = await this.prisma.note.findFirst({
      where: { id: noteId, project: { userId } },
      include: { project: { select: { user: { select: { timezone: true } } } } },
    });
    if (!note) return null;

    const wanted = [note.revision, ...(note.lastAnalyzedRevision === null ? [] : [note.lastAnalyzedRevision])];
    const [revisions, links, others, pending, ideas] = await Promise.all([
      this.prisma.noteRevision.findMany({ where: { noteId, revision: { in: wanted } } }),
      this.prisma.noteTaskLink.findMany({ where: { noteId }, include: { task: true }, orderBy: { createdAt: 'asc' } }),
      this.prisma.task.findMany({
        where: { projectId: note.projectId, noteLinks: { none: { noteId } } },
        orderBy: { createdAt: 'asc' },
        take: MAX_OTHER_TASKS,
      }),
      this.prisma.taskSuggestion.findMany({
        where: { noteId, status: 'PENDING' },
        select: { kind: true, taskId: true, changes: true },
      }),
      // Every status: converted and dismissed ideas must never come back.
      this.prisma.idea.findMany({
        where: { noteId },
        select: { text: true, sourceExcerpt: true, status: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const current = revisions.find((r) => r.revision === note.revision);
    const analyzed = revisions.find((r) => r.revision === note.lastAnalyzedRevision);

    return {
      note: {
        id: note.id,
        projectId: note.projectId,
        content: note.content,
        revision: note.revision,
        lastAnalyzedRevision: note.lastAnalyzedRevision,
        // note.updatedAt also moves when an analysis is recorded, so use the revision's time.
        editedAt: current?.createdAt ?? note.updatedAt,
      },
      timezone: note.project.user.timezone,
      currentHash: current?.contentHash ?? null,
      lastAnalyzedHash: analyzed?.contentHash ?? null,
      linkedTasks: links.map((link) => toContextTask(link.task, link.sourceExcerpt)),
      otherTasks: others.map((task) => toContextTask(task, null)),
      pendingSuggestions: pending.map(
        (s): PendingSuggestion => ({ kind: s.kind, taskId: s.taskId, changes: (s.changes as TaskFieldChanges | null) ?? null }),
      ),
      ideas,
    };
  }

  async markAnalyzed(noteId: string, revision: number): Promise<void> {
    await this.prisma.note.updateMany({ where: { id: noteId, revision }, data: { lastAnalyzedRevision: revision } });
  }

  async startRun(run: RunStart): Promise<string> {
    const created = await this.prisma.aiAnalysisRun.create({ data: { ...run, status: 'PENDING' }, select: { id: true } });
    return created.id;
  }

  async failRun(runId: string, error: string, metrics: RunMetrics): Promise<void> {
    await this.prisma.aiAnalysisRun.update({ where: { id: runId }, data: { status: 'FAILED', error, ...metrics } });
  }

  apply(
    runId: string,
    noteId: string,
    projectId: string,
    revision: number,
    plan: AnalysisPlan,
    metrics: RunMetrics,
  ): Promise<ApplyOutcome> {
    return this.prisma.$transaction(async (tx) => {
      // Lock the note row: a concurrent save waits until this commits, and a save that
      // already committed shows up here as a newer revision.
      const [locked] = await tx.$queryRaw<{ revision: number }[]>`
        SELECT revision FROM notes WHERE id = ${noteId}::uuid FOR UPDATE`;
      if (!locked || locked.revision !== revision) {
        await tx.aiAnalysisRun.update({
          where: { id: runId },
          data: { status: 'DISCARDED', error: 'Note changed during analysis', ...metrics },
        });
        return { status: 'stale', created: 0, updated: 0, suggested: 0, ideas: 0 };
      }

      const instructed = plan.intent === 'instruction';
      // Changes the user asked for count as manual edits, so a later full analysis only suggests.
      const userStamp = instructed ? { manuallyEditedAt: new Date() } : {};

      for (const create of plan.creates) {
        const { sourceExcerpt, dueDate, ...fields } = create;
        await tx.task.create({
          data: {
            ...fields,
            ...userStamp,
            dueDate: toDbDate(dueDate),
            projectId,
            source: 'AI',
            noteLinks: { create: { noteId, sourceExcerpt } },
          },
        });
      }

      const suggestions = [...plan.suggestions];
      let updated = 0;
      for (const update of plan.updates) {
        // Re-check under the transaction what the snapshot assumed: a manual edit or an
        // accepted unlink may have landed while the model was running. An instruction may
        // change any task still linked to the note, because the user asked for it.
        const guard = instructed ? {} : { source: 'AI' as const, manuallyEditedAt: null };
        const { count } = await tx.task.updateMany({
          where: { id: update.taskId, projectId, ...guard, noteLinks: { some: { noteId } } },
          data: { ...toTaskData(update.changes), ...userStamp },
        });
        if (count === 1) {
          updated += 1;
          // An instruction keeps the original wording on the link (README: "se guardará la referencia original").
          if (!instructed) {
            await tx.noteTaskLink.updateMany({
              where: { noteId, taskId: update.taskId },
              data: { sourceExcerpt: update.sourceExcerpt },
            });
          }
        } else if (!instructed && (await tx.noteTaskLink.count({ where: { noteId, taskId: update.taskId } })) > 0) {
          // Still linked but edited by hand meanwhile: ask instead of overwriting.
          suggestions.push({ kind: 'UPDATE', taskId: update.taskId, changes: update.changes, reason: null, sourceExcerpt: update.sourceExcerpt });
        }
        // No longer linked to this note: the note's text says nothing about it anymore, so drop it.
      }
      // The instruction corrected the selected text: point its tasks at the corrected wording.
      for (const relink of plan.relinks ?? []) {
        await tx.noteTaskLink.updateMany({
          where: { noteId, taskId: relink.taskId },
          data: { sourceExcerpt: relink.sourceExcerpt },
        });
      }

      if (suggestions.length > 0) {
        await tx.taskSuggestion.createMany({
          data: suggestions.map((s) => ({
            noteId,
            analysisRunId: runId,
            taskId: s.taskId,
            kind: s.kind,
            changes: s.changes ? (s.changes as Prisma.InputJsonValue) : Prisma.DbNull,
            reason: s.reason,
            sourceExcerpt: s.sourceExcerpt,
          })),
        });
      }

      if (plan.ideas.length > 0) {
        await tx.idea.createMany({ data: plan.ideas.map((idea) => ({ noteId, text: idea.text, sourceExcerpt: idea.sourceExcerpt })) });
      }

      // An instruction looks at one fragment only, so the note does not count as analyzed.
      if (!instructed) await tx.note.update({ where: { id: noteId }, data: { lastAnalyzedRevision: revision } });
      await tx.aiAnalysisRun.update({ where: { id: runId }, data: { status: 'SUCCEEDED', ...metrics } });
      return { status: 'applied', created: plan.creates.length, updated, suggested: suggestions.length, ideas: plan.ideas.length };
    });
  }
}

function toContextTask(task: TaskRow, sourceExcerpt: string | null): ContextTask {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    dueDate: fromDbDate(task.dueDate),
    dueTime: task.dueTime,
    priority: task.priority,
    status: task.status,
    source: task.source,
    manuallyEditedAt: task.manuallyEditedAt,
    sourceExcerpt,
  };
}

function toTaskData(changes: TaskFieldChanges): Prisma.TaskUpdateManyMutationInput {
  const { dueDate, ...rest } = changes;
  return dueDate === undefined ? rest : { ...rest, dueDate: toDbDate(dueDate) };
}
