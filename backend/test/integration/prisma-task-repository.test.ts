import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { NewTask } from '../../src/modules/tasks/domain/task.js';
import { PrismaTaskRepository } from '../../src/modules/tasks/infrastructure/prisma-task-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const tasks = new PrismaTaskRepository(prisma);

describe('PrismaTaskRepository', () => {
  let owner: string;
  let stranger: string;
  let projectId: string;

  function newTask(overrides: Partial<NewTask> = {}): NewTask {
    return {
      projectId,
      title: 'T',
      description: null,
      dueDate: null,
      dueTime: null,
      status: 'PENDING',
      priority: null,
      source: 'MANUAL',
      ...overrides,
    };
  }

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    stranger = (await prisma.user.create({ data: { name: 'Stranger', email: 'stranger@mimir.dev' } })).id;
    projectId = (await prisma.project.create({ data: { userId: owner, name: 'P' } })).id;
  });
  afterAll(() => prisma.$disconnect());

  it('round-trips the calendar date and time without shifting the day', async () => {
    const created = await tasks.create(newTask({ dueDate: '2026-12-31', dueTime: '23:45' }));

    const found = await tasks.findById(owner, created.id);

    expect(found).toMatchObject({ dueDate: '2026-12-31', dueTime: '23:45' });
    const raw = await prisma.$queryRaw<{ due_date: string }[]>`
      SELECT due_date::text AS due_date FROM tasks WHERE id = ${created.id}::uuid`;
    expect(raw[0]?.due_date).toBe('2026-12-31');
  });

  it('keeps absent attributes null', async () => {
    const created = await tasks.create(newTask());

    expect(created).toMatchObject({ description: null, dueDate: null, dueTime: null, priority: null });
  });

  it('filters by status in creation order', async () => {
    await tasks.create(newTask({ title: 'A' }));
    await tasks.create(newTask({ title: 'B', status: 'COMPLETED' }));
    await tasks.create(newTask({ title: 'C' }));

    const pending = await tasks.listByProject(owner, projectId, { status: 'PENDING' });
    const all = await tasks.listByProject(owner, projectId, {});

    expect(pending.map((t) => t.title)).toEqual(['A', 'C']);
    expect(all.map((t) => t.title)).toEqual(['A', 'B', 'C']);
  });

  it('updates the date, clears fields, and changes status', async () => {
    const created = await tasks.create(newTask({ dueDate: '2026-11-26', dueTime: '09:30' }));

    const updated = await tasks.update(owner, created.id, { dueDate: '2026-11-27', dueTime: null, status: 'IN_PROGRESS' });

    expect(updated).toMatchObject({ dueDate: '2026-11-27', dueTime: null, status: 'IN_PROGRESS', title: 'T' });
  });

  it('persists the manual-edit timestamp', async () => {
    const created = await tasks.create(newTask());
    const editedAt = new Date('2026-11-22T12:00:00.000Z');

    await tasks.update(owner, created.id, { title: 'Edited', manuallyEditedAt: editedAt });

    expect((await tasks.findById(owner, created.id))?.manuallyEditedAt).toEqual(editedAt);
  });

  it("hides another user's task from every operation", async () => {
    const created = await tasks.create(newTask({ title: 'Mine' }));

    expect(await tasks.projectExists(stranger, projectId)).toBe(false);
    expect(await tasks.findById(stranger, created.id)).toBeNull();
    expect(await tasks.listByProject(stranger, projectId, {})).toEqual([]);
    expect(await tasks.update(stranger, created.id, { title: 'Hijacked' })).toBeNull();
    expect(await tasks.delete(stranger, created.id)).toBe(false);
    expect((await tasks.findById(owner, created.id))?.title).toBe('Mine');
  });

  it('deletes the task for its owner', async () => {
    const created = await tasks.create(newTask());

    expect(await tasks.delete(owner, created.id)).toBe(true);
    expect(await prisma.task.count()).toBe(0);
  });

  describe('note links', () => {
    let noteId: string;
    let otherNoteId: string;

    async function link(note: string, taskId: string, sourceExcerpt: string, createdAt: string) {
      await prisma.noteTaskLink.create({ data: { noteId: note, taskId, sourceExcerpt, createdAt: new Date(createdAt) } });
    }

    beforeEach(async () => {
      noteId = (await prisma.note.create({ data: { projectId } })).id;
      otherNoteId = (await prisma.note.create({ data: { projectId } })).id;
    });

    it('returns no links for an unlinked task from every operation', async () => {
      const created = await tasks.create(newTask());

      expect(created.links).toEqual([]);
      expect((await tasks.findById(owner, created.id))?.links).toEqual([]);
      expect((await tasks.listByProject(owner, projectId, {}))[0]?.links).toEqual([]);
      expect((await tasks.update(owner, created.id, { title: 'U' }))?.links).toEqual([]);
    });

    it('includes the links of each task in link creation order', async () => {
      const created = await tasks.create(newTask());
      await link(otherNoteId, created.id, 'later', '2026-11-22T10:00:00.000Z');
      await link(noteId, created.id, 'earlier', '2026-11-21T10:00:00.000Z');

      const expected = [
        { noteId, sourceExcerpt: 'earlier' },
        { noteId: otherNoteId, sourceExcerpt: 'later' },
      ];
      expect((await tasks.findById(owner, created.id))?.links).toEqual(expected);
      expect((await tasks.listByProject(owner, projectId, {}))[0]?.links).toEqual(expected);
      expect((await tasks.update(owner, created.id, { status: 'COMPLETED' }))?.links).toEqual(expected);
    });

    it('lists only the tasks linked to a note, in creation order', async () => {
      const a = await tasks.create(newTask({ title: 'A' }));
      await tasks.create(newTask({ title: 'Manual' }));
      const c = await tasks.create(newTask({ title: 'C' }));
      const elsewhere = await tasks.create(newTask({ title: 'Elsewhere' }));
      await link(noteId, c.id, 'c text', '2026-11-21T10:00:00.000Z');
      await link(noteId, a.id, 'a text', '2026-11-22T10:00:00.000Z');
      await link(otherNoteId, elsewhere.id, 'other', '2026-11-22T10:00:00.000Z');

      const linked = await tasks.listByNote(owner, noteId);

      expect(linked.map((task) => task.title)).toEqual(['A', 'C']);
      expect(linked[0]?.links).toEqual([{ noteId, sourceExcerpt: 'a text' }]);
    });

    it("hides another user's note and its tasks", async () => {
      const created = await tasks.create(newTask());
      await link(noteId, created.id, 'x', '2026-11-22T10:00:00.000Z');

      expect(await tasks.noteExists(owner, noteId)).toBe(true);
      expect(await tasks.noteExists(stranger, noteId)).toBe(false);
      expect(await tasks.listByNote(stranger, noteId)).toEqual([]);
    });
  });
});
