import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaSuggestionRepository } from '../../src/modules/suggestions/infrastructure/prisma-suggestion-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const suggestions = new PrismaSuggestionRepository(prisma);

describe('PrismaSuggestionRepository', () => {
  let owner: string;
  let stranger: string;
  let noteId: string;
  let taskId: string;
  let runId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    stranger = (await prisma.user.create({ data: { name: 'Stranger', email: 'stranger@mimir.dev' } })).id;
    const projectId = (await prisma.project.create({ data: { userId: owner, name: 'P' } })).id;
    noteId = (await prisma.note.create({ data: { projectId, content: 'pagar la luz el viernes', revision: 1 } })).id;
    taskId = (
      await prisma.task.create({
        data: {
          projectId,
          title: 'Pagar la luz (Edenor)',
          source: 'AI',
          manuallyEditedAt: new Date(),
          noteLinks: { create: { noteId, sourceExcerpt: 'pagar la luz' } },
        },
      })
    ).id;
    runId = (
      await prisma.aiAnalysisRun.create({ data: { noteId, revision: 1, mode: 'FULL', provider: 'fake', model: 'm' } })
    ).id;
  });
  afterAll(() => prisma.$disconnect());

  function suggest(kind: 'UPDATE' | 'UNLINK' | 'REVIEW', changes?: object) {
    return prisma.taskSuggestion.create({
      data: { noteId, taskId, analysisRunId: runId, kind, ...(changes ? { changes } : {}), reason: 'r' },
    });
  }

  it('lists suggestions by status with the task title', async () => {
    await suggest('UPDATE', { dueDate: '2026-11-27' });
    const rejected = await suggest('REVIEW');
    await prisma.taskSuggestion.update({ where: { id: rejected.id }, data: { status: 'REJECTED' } });

    const pending = await suggestions.listByNote(owner, noteId, 'PENDING');

    expect(pending).toEqual([
      expect.objectContaining({ kind: 'UPDATE', taskTitle: 'Pagar la luz (Edenor)', changes: { dueDate: '2026-11-27' } }),
    ]);
    expect(await suggestions.listByNote(stranger, noteId, 'PENDING')).toEqual([]);
  });

  it('applies an accepted update and keeps the manual title', async () => {
    const s = await suggest('UPDATE', { dueDate: '2026-11-27', priority: 'HIGH' });

    const result = await suggestions.resolve(owner, s.id, 'ACCEPTED');

    expect(result).toMatchObject({ status: 'resolved', suggestion: { status: 'ACCEPTED' } });
    const task = await prisma.task.findUniqueOrThrow({ where: { id: taskId } });
    expect(task).toMatchObject({ title: 'Pagar la luz (Edenor)', priority: 'HIGH' });
    expect(task.dueDate?.toISOString().slice(0, 10)).toBe('2026-11-27');
  });

  it('accepting an unlink removes only the link and keeps the task', async () => {
    const s = await suggest('UNLINK');

    await suggestions.resolve(owner, s.id, 'ACCEPTED');

    expect(await prisma.noteTaskLink.count()).toBe(0);
    expect(await prisma.task.count()).toBe(1);
  });

  it('rejecting leaves the task untouched', async () => {
    const s = await suggest('UPDATE', { dueDate: '2026-11-27' });

    const result = await suggestions.resolve(owner, s.id, 'REJECTED');

    expect(result).toMatchObject({ status: 'resolved', suggestion: { status: 'REJECTED' } });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).dueDate).toBeNull();
  });

  it('resolves each suggestion once, even with concurrent decisions', async () => {
    const s = await suggest('UPDATE', { dueDate: '2026-11-27' });

    const results = await Promise.all([
      suggestions.resolve(owner, s.id, 'ACCEPTED'),
      suggestions.resolve(owner, s.id, 'REJECTED'),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(['already_resolved', 'resolved']);
    expect(await suggestions.resolve(owner, s.id, 'ACCEPTED')).toEqual({ status: 'already_resolved' });
  });

  it("answers not found for another user's suggestion and changes nothing", async () => {
    const s = await suggest('UPDATE', { dueDate: '2026-11-27' });

    expect(await suggestions.resolve(stranger, s.id, 'ACCEPTED')).toEqual({ status: 'not_found' });
    expect((await prisma.taskSuggestion.findUniqueOrThrow({ where: { id: s.id } })).status).toBe('PENDING');
  });

  it('refuses stored changes that are not valid, applying nothing', async () => {
    const s = await suggest('UPDATE', { dueDate: 'jueves' });

    await expect(suggestions.resolve(owner, s.id, 'ACCEPTED')).rejects.toThrow();

    expect((await prisma.taskSuggestion.findUniqueOrThrow({ where: { id: s.id } })).status).toBe('PENDING');
    expect((await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).dueDate).toBeNull();
  });
});
