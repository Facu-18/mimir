import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaProjectRepository } from '../../src/modules/projects/infrastructure/prisma-project-repository.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const projects = new PrismaProjectRepository(prisma);

async function createUser(email: string): Promise<string> {
  const user = await prisma.user.create({ data: { name: email, email } });
  return user.id;
}

describe('PrismaProjectRepository', () => {
  let owner: string;
  let stranger: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = await createUser('owner@mimir.dev');
    stranger = await createUser('stranger@mimir.dev');
  });
  afterAll(() => prisma.$disconnect());

  it('creates and lists projects per owner, oldest first', async () => {
    await projects.create({ userId: owner, name: 'First', description: null });
    await projects.create({ userId: owner, name: 'Second', description: 'Two' });
    await projects.create({ userId: stranger, name: 'Theirs', description: null });

    const listed = await projects.listByUser(owner);

    expect(listed.map((p) => p.name)).toEqual(['First', 'Second']);
  });

  it('finds a project only for its owner', async () => {
    const project = await projects.create({ userId: owner, name: 'Mine', description: null });

    expect(await projects.findById(owner, project.id)).toMatchObject({ name: 'Mine' });
    expect(await projects.findById(stranger, project.id)).toBeNull();
  });

  it('updates for the owner and returns null for anyone else', async () => {
    const project = await projects.create({ userId: owner, name: 'Old', description: 'Keep' });

    expect(await projects.update(stranger, project.id, { name: 'Hijacked' })).toBeNull();
    const updated = await projects.update(owner, project.id, { name: 'New' });

    expect(updated).toMatchObject({ name: 'New', description: 'Keep' });
  });

  it('defaults emoji, favorite, and archive fields on create', async () => {
    const project = await projects.create({ userId: owner, name: 'Plain', description: null });

    expect(project).toMatchObject({ emoji: null, isFavorite: false, archivedAt: null });
  });

  it('stores and updates emoji, favorite, and archivedAt', async () => {
    const archivedAt = new Date('2026-03-01T10:00:00.000Z');
    const project = await projects.create({ userId: owner, name: 'P', description: null, emoji: '📝', isFavorite: true });

    expect(project).toMatchObject({ emoji: '📝', isFavorite: true, archivedAt: null });
    const updated = await projects.update(owner, project.id, { emoji: null, isFavorite: false, archivedAt });
    expect(updated).toMatchObject({ emoji: null, isFavorite: false, archivedAt });
  });

  it('filters the owner list by archived state, and lists all without a filter', async () => {
    await projects.create({ userId: owner, name: 'Active', description: null });
    await projects.create({ userId: owner, name: 'Shelved', description: null, archivedAt: new Date() });
    await projects.create({ userId: stranger, name: 'Theirs', description: null, archivedAt: new Date() });

    expect((await projects.listByUser(owner, { archived: true })).map((p) => p.name)).toEqual(['Shelved']);
    expect((await projects.listByUser(owner, { archived: false })).map((p) => p.name)).toEqual(['Active']);
    expect((await projects.listByUser(owner)).map((p) => p.name)).toEqual(['Active', 'Shelved']);
  });

  it('deletes for the owner only and cascades to notes and tasks', async () => {
    const project = await projects.create({ userId: owner, name: 'P', description: null });
    await prisma.note.create({ data: { projectId: project.id } });
    await prisma.task.create({ data: { projectId: project.id, title: 'T' } });

    expect(await projects.delete(stranger, project.id)).toBe(false);
    expect(await projects.delete(owner, project.id)).toBe(true);

    expect(await prisma.project.count()).toBe(0);
    expect(await prisma.note.count()).toBe(0);
    expect(await prisma.task.count()).toBe(0);
  });
});
