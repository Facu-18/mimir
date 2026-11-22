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
