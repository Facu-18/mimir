import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaIdeaRepository } from '../../src/modules/ideas/infrastructure/prisma-idea-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const ideas = new PrismaIdeaRepository(prisma);

describe('PrismaIdeaRepository', () => {
  let owner: string;
  let stranger: string;
  let projectId: string;
  let noteId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    stranger = (await prisma.user.create({ data: { name: 'Stranger', email: 'stranger@mimir.dev' } })).id;
    projectId = (await prisma.project.create({ data: { userId: owner, name: 'P' } })).id;
    noteId = (
      await prisma.note.create({ data: { projectId, content: 'Idea: probar una vista más compacta del panel.', revision: 1 } })
    ).id;
  });
  afterAll(() => prisma.$disconnect());

  function keep(text = 'Probar una vista más compacta del panel.', status: 'KEPT' | 'CONVERTED' | 'DISMISSED' = 'KEPT') {
    return prisma.idea.create({ data: { noteId, text, sourceExcerpt: 'Idea: probar una vista más compacta del panel.', status } });
  }

  it('lists ideas by status, scoped to the owner', async () => {
    const kept = await keep();
    await keep('Usar colores', 'DISMISSED');

    expect(await ideas.listByNote(owner, noteId, 'KEPT')).toEqual([expect.objectContaining({ id: kept.id, status: 'KEPT', taskId: null })]);
    expect((await ideas.listByNote(owner, noteId, 'DISMISSED')).map((i) => i.text)).toEqual(['Usar colores']);
    expect(await ideas.listByNote(stranger, noteId, 'KEPT')).toEqual([]);
    expect(await ideas.noteExists(stranger, noteId)).toBe(false);
  });

  it('converts a kept idea into a manual task linked to the note', async () => {
    const idea = await keep();

    const result = await ideas.convert(owner, idea.id);

    expect(result.status).toBe('converted');
    if (result.status !== 'converted') return;
    expect(result.task).toMatchObject({
      projectId,
      title: 'Probar una vista más compacta del panel.',
      dueDate: null,
      dueTime: null,
      priority: null,
      status: 'PENDING',
      source: 'MANUAL',
      links: [{ noteId, sourceExcerpt: 'Idea: probar una vista más compacta del panel.' }],
    });
    expect(result.idea).toMatchObject({ status: 'CONVERTED', taskId: result.task.id });
    expect(await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).toMatchObject({
      status: 'CONVERTED',
      taskId: result.task.id,
    });
  });

  it('claims an idea once: a second decision changes nothing', async () => {
    const idea = await keep();

    const [first, second] = await Promise.all([ideas.convert(owner, idea.id), ideas.convert(owner, idea.id)]);

    expect([first.status, second.status].sort()).toEqual(['already_resolved', 'converted']);
    expect(await prisma.task.count()).toBe(1);
    expect((await ideas.dismiss(owner, idea.id)).status).toBe('already_resolved');
  });

  it('dismisses a kept idea without creating a task', async () => {
    const idea = await keep();

    const result = await ideas.dismiss(owner, idea.id);

    expect(result).toMatchObject({ status: 'dismissed', idea: { status: 'DISMISSED', taskId: null } });
    expect(await prisma.task.count()).toBe(0);
  });

  it("answers not found for another user's idea and leaves it kept", async () => {
    const idea = await keep();

    expect((await ideas.convert(stranger, idea.id)).status).toBe('not_found');
    expect((await ideas.dismiss(stranger, idea.id)).status).toBe('not_found');
    expect(await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).toMatchObject({ status: 'KEPT' });
    expect(await prisma.task.count()).toBe(0);
  });

  it('keeps a converted idea when its task is deleted', async () => {
    const idea = await keep();
    const result = await ideas.convert(owner, idea.id);
    if (result.status !== 'converted') throw new Error('not converted');

    await prisma.task.delete({ where: { id: result.task.id } });

    expect(await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).toMatchObject({ status: 'CONVERTED', taskId: null });
  });
});
