import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createProjectsModule } from '../../src/modules/projects/index.js';
import { InMemoryProjectRepository } from '../support/in-memory-project-repository.js';
import { TEST_USER_ID, createTestApp } from '../support/test-app.js';

const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002';
const MISSING_ID = '00000000-0000-4000-8000-0000000000ff';

describe('Projects API', () => {
  let repository: InMemoryProjectRepository;
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    repository = new InMemoryProjectRepository();
    app = createTestApp({ modules: [createProjectsModule(repository)] });
  });

  describe('POST /api/projects', () => {
    it('creates a project for the current user', async () => {
      const res = await request(app).post('/api/projects').send({ name: '  Mudanza  ', description: 'Cajas' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ name: 'Mudanza', description: 'Cajas' });
      expect(res.body.id).toEqual(expect.any(String));
      expect(res.body).not.toHaveProperty('userId');
      expect(await repository.listByUser(TEST_USER_ID)).toHaveLength(1);
    });

    it('stores a missing or blank description as null', async () => {
      const missing = await request(app).post('/api/projects').send({ name: 'A' });
      const blank = await request(app).post('/api/projects').send({ name: 'B', description: '   ' });

      expect(missing.body.description).toBeNull();
      expect(blank.body.description).toBeNull();
    });

    it('rejects a blank name with field details and stores nothing', async () => {
      const res = await request(app).post('/api/projects').send({ name: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toEqual([{ path: 'name', message: 'Name is required' }]);
      expect(await repository.listByUser(TEST_USER_ID)).toHaveLength(0);
    });

    it('defaults emoji, favorite, and archive fields when they are not sent', async () => {
      const res = await request(app).post('/api/projects').send({ name: 'Plain' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ emoji: null, isFavorite: false, archivedAt: null });
    });

    it('stores the emoji and favorite flag sent on create', async () => {
      const res = await request(app).post('/api/projects').send({ name: 'Mudanza', emoji: '📝', isFavorite: true });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ emoji: '📝', isFavorite: true });
    });

    it('archives on create when archived is true', async () => {
      const res = await request(app).post('/api/projects').send({ name: 'Old', archived: true });

      expect(res.status).toBe(201);
      expect(res.body.archivedAt).toEqual(expect.any(String));
      expect(new Date(res.body.archivedAt).toISOString()).toBe(res.body.archivedAt);
    });

    it('rejects a blank or overlong emoji and stores nothing', async () => {
      const blank = await request(app).post('/api/projects').send({ name: 'A', emoji: '  ' });
      const long = await request(app).post('/api/projects').send({ name: 'B', emoji: 'x'.repeat(17) });

      expect(blank.status).toBe(400);
      expect(blank.body.error.details[0].path).toBe('emoji');
      expect(long.status).toBe(400);
      expect(long.body.error.details[0].path).toBe('emoji');
      expect(await repository.listByUser(TEST_USER_ID)).toHaveLength(0);
    });
  });

  describe('GET /api/projects', () => {
    it("lists only the current user's projects", async () => {
      await repository.create({ userId: TEST_USER_ID, name: 'Mine', description: null });
      await repository.create({ userId: OTHER_USER_ID, name: 'Theirs', description: null });

      const res = await request(app).get('/api/projects');

      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { name: string }) => p.name)).toEqual(['Mine']);
    });

    it('filters by archived=true and archived=false, and lists all without the filter', async () => {
      await repository.create({ userId: TEST_USER_ID, name: 'Active', description: null });
      await repository.create({ userId: TEST_USER_ID, name: 'Shelved', description: null, archivedAt: new Date() });

      const archived = await request(app).get('/api/projects?archived=true');
      const active = await request(app).get('/api/projects?archived=false');
      const all = await request(app).get('/api/projects');

      expect(archived.body.data.map((p: { name: string }) => p.name)).toEqual(['Shelved']);
      expect(active.body.data.map((p: { name: string }) => p.name)).toEqual(['Active']);
      expect(all.body.data.map((p: { name: string }) => p.name)).toEqual(['Active', 'Shelved']);
    });

    it('rejects an archived filter that is not true or false', async () => {
      const res = await request(app).get('/api/projects?archived=yes');

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('archived');
    });
  });

  describe('GET /api/projects/:id', () => {
    it('returns the project', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'Mine', description: null });

      const res = await request(app).get(`/api/projects/${project.id}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        id: project.id,
        name: 'Mine',
        description: null,
        emoji: null,
        isFavorite: false,
        archivedAt: null,
        createdAt: project.createdAt.toISOString(),
        updatedAt: project.updatedAt.toISOString(),
      });
    });

    it("answers 404 for another user's project", async () => {
      const project = await repository.create({ userId: OTHER_USER_ID, name: 'Theirs', description: null });

      const res = await request(app).get(`/api/projects/${project.id}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('answers 400 for an id that is not a UUID', async () => {
      const res = await request(app).get('/api/projects/not-a-uuid');

      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([{ path: 'id', message: 'Project id must be a UUID' }]);
    });
  });

  describe('PATCH /api/projects/:id', () => {
    it('updates only the fields sent', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'Old', description: 'Keep me' });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({ name: 'New' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: 'New', description: 'Keep me' });
    });

    it('keeps emoji, favorite, and archive fields when they are not sent', async () => {
      const project = await repository.create({
        userId: TEST_USER_ID,
        name: 'Old',
        description: null,
        emoji: '📦',
        isFavorite: true,
        archivedAt: new Date('2026-02-01T00:00:00.000Z'),
      });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({ name: 'New' });

      expect(res.body).toMatchObject({
        name: 'New',
        emoji: '📦',
        isFavorite: true,
        archivedAt: '2026-02-01T00:00:00.000Z',
      });
    });

    it('sets and clears the emoji', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: null });

      const set = await request(app).patch(`/api/projects/${project.id}`).send({ emoji: '🚚' });
      const cleared = await request(app).patch(`/api/projects/${project.id}`).send({ emoji: null });

      expect(set.body.emoji).toBe('🚚');
      expect(cleared.body.emoji).toBeNull();
    });

    it('toggles the favorite flag', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: null });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({ isFavorite: true });

      expect(res.status).toBe(200);
      expect(res.body.isFavorite).toBe(true);
    });

    it('archives with archived=true and unarchives with archived=false', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: null });

      const archived = await request(app).patch(`/api/projects/${project.id}`).send({ archived: true });
      const restored = await request(app).patch(`/api/projects/${project.id}`).send({ archived: false });

      expect(archived.body.archivedAt).toEqual(expect.any(String));
      expect(new Date(archived.body.archivedAt).toISOString()).toBe(archived.body.archivedAt);
      expect(restored.body.archivedAt).toBeNull();
      expect((await repository.findById(TEST_USER_ID, project.id))?.archivedAt).toBeNull();
    });

    it('clears the description when sent as null', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: 'Old' });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({ description: null });

      expect(res.body.description).toBeNull();
    });

    it('rejects an empty body', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: null });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({});

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toBe('Provide at least one field to update');
    });

    it("answers 404 and leaves another user's project untouched", async () => {
      const project = await repository.create({ userId: OTHER_USER_ID, name: 'Theirs', description: null });

      const res = await request(app).patch(`/api/projects/${project.id}`).send({ name: 'Hijacked' });

      expect(res.status).toBe(404);
      expect((await repository.findById(OTHER_USER_ID, project.id))?.name).toBe('Theirs');
    });
  });

  describe('DELETE /api/projects/:id', () => {
    it('deletes the project', async () => {
      const project = await repository.create({ userId: TEST_USER_ID, name: 'P', description: null });

      const res = await request(app).delete(`/api/projects/${project.id}`);

      expect(res.status).toBe(204);
      expect(await repository.findById(TEST_USER_ID, project.id)).toBeNull();
    });

    it('answers 404 for a missing project', async () => {
      const res = await request(app).delete(`/api/projects/${MISSING_ID}`);

      expect(res.status).toBe(404);
    });

    it("answers 404 and keeps another user's project", async () => {
      const project = await repository.create({ userId: OTHER_USER_ID, name: 'Theirs', description: null });

      const res = await request(app).delete(`/api/projects/${project.id}`);

      expect(res.status).toBe(404);
      expect(await repository.findById(OTHER_USER_ID, project.id)).not.toBeNull();
    });
  });
});
