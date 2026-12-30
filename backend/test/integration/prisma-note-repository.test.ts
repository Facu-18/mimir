import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { hashContent } from '../../src/modules/notes/domain/content-hash.js';
import { PrismaNoteRepository } from '../../src/modules/notes/infrastructure/prisma-note-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const notes = new PrismaNoteRepository(prisma);

function save(baseRevision: number, content: string) {
  return { baseRevision, content, contentHash: hashContent(content) };
}

describe('PrismaNoteRepository', () => {
  let owner: string;
  let stranger: string;
  let projectId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    stranger = (await prisma.user.create({ data: { name: 'Stranger', email: 'stranger@mimir.dev' } })).id;
    projectId = (await prisma.project.create({ data: { userId: owner, name: 'P' } })).id;
  });
  afterAll(() => prisma.$disconnect());

  it('checks project ownership', async () => {
    expect(await notes.projectExists(owner, projectId)).toBe(true);
    expect(await notes.projectExists(stranger, projectId)).toBe(false);
  });

  it('creates an empty note at revision 0 and a written one at revision 1 with history', async () => {
    const empty = await notes.create(projectId, null);
    const written = await notes.create(projectId, { content: 'hola', contentHash: hashContent('hola') });

    expect(empty).toMatchObject({ content: '', revision: 0 });
    expect(written).toMatchObject({ content: 'hola', revision: 1 });
    const history = await prisma.noteRevision.findMany();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ noteId: written.id, revision: 1, contentHash: hashContent('hola') });
  });

  it('saves the next revision and records its hash', async () => {
    const note = await notes.create(projectId, null);

    const result = await notes.saveContent(owner, note.id, save(0, 'v1'));

    expect(result).toMatchObject({ status: 'saved', note: { content: 'v1', revision: 1 } });
    expect(await prisma.noteRevision.findMany({ select: { revision: true, contentHash: true } })).toEqual([
      { revision: 1, contentHash: hashContent('v1') },
    ]);
  });

  it('reports a conflict from a stale base and keeps the stored content', async () => {
    const note = await notes.create(projectId, null);
    await notes.saveContent(owner, note.id, save(0, 'v1'));

    const result = await notes.saveContent(owner, note.id, save(0, 'stale'));

    expect(result).toEqual({ status: 'conflict', currentRevision: 1 });
    expect((await notes.findById(owner, note.id))?.content).toBe('v1');
    expect(await prisma.noteRevision.count()).toBe(1);
  });

  it('lets exactly one of two concurrent saves from the same base win', async () => {
    const note = await notes.create(projectId, null);

    const results = await Promise.all([
      notes.saveContent(owner, note.id, save(0, 'first')),
      notes.saveContent(owner, note.id, save(0, 'second')),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(['conflict', 'saved']);
    const stored = await notes.findById(owner, note.id);
    const winner = results.find((r) => r.status === 'saved');
    expect(stored).toMatchObject({ revision: 1, content: winner?.status === 'saved' ? winner.note.content : '' });
    expect(await prisma.noteRevision.count()).toBe(1);
  });

  it("hides another user's note from every operation", async () => {
    const note = await notes.create(projectId, { content: 'mine', contentHash: hashContent('mine') });

    expect(await notes.findById(stranger, note.id)).toBeNull();
    expect(await notes.listByProject(stranger, projectId)).toEqual([]);
    expect(await notes.saveContent(stranger, note.id, save(1, 'hijack'))).toEqual({ status: 'not_found' });
    expect(await notes.delete(stranger, note.id)).toBe(false);
    expect((await notes.findById(owner, note.id))?.content).toBe('mine');
  });

  it('creates a note with a title, and without one as null', async () => {
    const titled = await notes.create(projectId, null, 'Plan');
    const untitled = await notes.create(projectId, null);

    expect(titled.title).toBe('Plan');
    expect(untitled.title).toBeNull();
  });

  it('renames for the owner only, without touching content, revision, or history', async () => {
    const note = await notes.create(projectId, { content: 'hola', contentHash: hashContent('hola') });

    expect(await notes.rename(stranger, note.id, 'Hijacked')).toBeNull();
    const renamed = await notes.rename(owner, note.id, 'Mudanza');

    expect(renamed).toMatchObject({ id: note.id, title: 'Mudanza', content: 'hola', revision: 1 });
    expect(await notes.rename(owner, note.id, null)).toMatchObject({ title: null, revision: 1 });
    expect(await prisma.noteRevision.count()).toBe(1);
  });

  it('deletes the note with its revision history', async () => {
    const note = await notes.create(projectId, { content: 'x', contentHash: hashContent('x') });

    expect(await notes.delete(owner, note.id)).toBe(true);

    expect(await prisma.note.count()).toBe(0);
    expect(await prisma.noteRevision.count()).toBe(0);
  });
});

describe('PrismaNoteRepository.reset', () => {
  let owner: string;
  let projectId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    projectId = (await prisma.project.create({ data: { userId: owner, name: 'P' } })).id;
  });

  async function seed() {
    const text = 'El jueves limpiar la pc. Comprar cables.';
    const note = await notes.create(projectId, { content: text, contentHash: hashContent(text) });
    const other = await notes.create(projectId, { content: 'Otra nota', contentHash: hashContent('Otra nota') });
    const linked = await prisma.task.create({
      data: { projectId, title: 'Limpiar la pc', source: 'AI', noteLinks: { create: { noteId: note.id, sourceExcerpt: 'El jueves limpiar la pc' } } },
    });
    const shared = await prisma.task.create({
      data: { projectId, title: 'Comprar cables', noteLinks: { create: [{ noteId: note.id, sourceExcerpt: 'Comprar cables' }, { noteId: other.id, sourceExcerpt: 'Otra nota' }] } },
    });
    const manual = await prisma.task.create({ data: { projectId, title: 'Tarea del board' } });
    await prisma.idea.create({ data: { noteId: note.id, text: 'Una idea', sourceExcerpt: 'Comprar cables' } });
    return { note, other, linked, shared, manual };
  }

  it('empties the note as a new, already analyzed revision and deletes the tasks that came only from it', async () => {
    const { note, other, linked, shared, manual } = await seed();

    const result = await notes.reset(owner, note.id, save(1, ''));

    expect(result).toMatchObject({ status: 'reset', deletedTasks: 1, note: { content: '', revision: 2, lastAnalyzedRevision: 2 } });
    expect(await prisma.task.findUnique({ where: { id: linked.id } })).toBeNull();
    // A task another note still links keeps living there; a task no note links is not the note's.
    expect(await prisma.task.findUnique({ where: { id: shared.id } })).not.toBeNull();
    expect(await prisma.task.findUnique({ where: { id: manual.id } })).not.toBeNull();
    expect(await prisma.noteTaskLink.count({ where: { noteId: note.id } })).toBe(0);
    expect(await prisma.noteTaskLink.count({ where: { noteId: other.id } })).toBe(1);
    expect(await prisma.idea.count({ where: { noteId: note.id } })).toBe(0);
    expect(await prisma.noteRevision.findMany({ where: { noteId: note.id }, select: { revision: true } })).toHaveLength(2);
  });

  it('changes nothing on a stale revision or for another user', async () => {
    const { note } = await seed();
    const stranger = (await prisma.user.create({ data: { name: 'S', email: 's@mimir.dev' } })).id;

    expect(await notes.reset(owner, note.id, save(5, ''))).toEqual({ status: 'conflict', currentRevision: 1 });
    expect(await notes.reset(stranger, note.id, save(1, ''))).toEqual({ status: 'not_found' });
    expect(await prisma.task.count()).toBe(3);
    expect((await prisma.note.findUniqueOrThrow({ where: { id: note.id } })).revision).toBe(1);
  });
});
