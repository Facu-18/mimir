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
  });

  describe('GET /api/projects', () => {
    it("lists only the current user's projects", async () => {
      await repository.create({ userId: TEST_USER_ID, name: 'Mine', description: null });
      await repository.create({ userId: OTHER_USER_ID, name: 'Theirs', description: null });

      const res = await request(app).get('/api/projects');

      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { name: string }) => p.name)).toEqual(['Mine']);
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
