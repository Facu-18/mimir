import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTasksModule } from '../../src/modules/tasks/index.js';
import { InMemoryTaskRepository } from '../support/in-memory-task-repository.js';
import { TEST_USER_ID, createTestApp } from '../support/test-app.js';

const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002';
const MISSING_ID = '00000000-0000-4000-8000-0000000000ff';

describe('Tasks API', () => {
  let repository: InMemoryTaskRepository;
  let app: ReturnType<typeof createTestApp>;
  let projectId: string;

  beforeEach(() => {
    repository = new InMemoryTaskRepository();
    app = createTestApp({ modules: [createTasksModule(repository)] });
    projectId = repository.addProject(TEST_USER_ID);
  });

  async function createTask(body: Record<string, unknown> = { title: 'Llamar al flete' }) {
    const res = await request(app).post(`/api/projects/${projectId}/tasks`).send(body);
    return res.body as { id: string };
  }

  describe('POST /api/projects/:projectId/tasks', () => {
    it('creates a pending manual task and leaves absent fields empty', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/tasks`).send({ title: '  Comprar cajas ' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        projectId,
        title: 'Comprar cajas',
        description: null,
        dueDate: null,
        dueTime: null,
        status: 'PENDING',
        priority: null,
        source: 'MANUAL',
      });
    });

    it('stores every provided field', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/tasks`).send({
        title: 'Flete',
        description: 'Pedir presupuesto',
        dueDate: '2026-11-26',
        dueTime: '09:30',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      });

      expect(res.body).toMatchObject({
        description: 'Pedir presupuesto',
        dueDate: '2026-11-26',
        dueTime: '09:30',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      });
    });

    it('ignores a client attempt to mark the task as AI-generated', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/tasks`).send({ title: 'T', source: 'AI' });

      expect(res.body.source).toBe('MANUAL');
    });

    it('rejects an invalid date, time, status, and priority', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/tasks`).send({
        title: 'T',
        dueDate: '2026-02-30',
        dueTime: '25:00',
        status: 'DONE',
        priority: 'URGENT',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
        'dueDate',
        'dueTime',
        'priority',
        'status',
      ]);
    });

    it('rejects a blank title', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/tasks`).send({ title: ' ' });

      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([{ path: 'title', message: 'Title is required' }]);
    });

    it("answers 404 for another user's project and stores nothing", async () => {
      const theirs = repository.addProject(OTHER_USER_ID);

      const res = await request(app).post(`/api/projects/${theirs}/tasks`).send({ title: 'T' });

      expect(res.status).toBe(404);
      expect(await repository.listByProject(OTHER_USER_ID, theirs, {})).toHaveLength(0);
    });
  });

  describe('GET /api/projects/:projectId/tasks', () => {
    it('lists all tasks, or only one status for a Kanban column', async () => {
      await createTask({ title: 'A' });
      await createTask({ title: 'B', status: 'COMPLETED' });

      const all = await request(app).get(`/api/projects/${projectId}/tasks`);
      const completed = await request(app).get(`/api/projects/${projectId}/tasks?status=COMPLETED`);

      expect(all.body.data.map((t: { title: string }) => t.title)).toEqual(['A', 'B']);
      expect(completed.body.data.map((t: { title: string }) => t.title)).toEqual(['B']);
    });

    it('rejects an unknown status filter', async () => {
      const res = await request(app).get(`/api/projects/${projectId}/tasks?status=DONE`);

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('status');
    });

    it("answers 404 for another user's project", async () => {
      const res = await request(app).get(`/api/projects/${repository.addProject(OTHER_USER_ID)}/tasks`);

      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/tasks/:id', () => {
    it('returns the task', async () => {
      const task = await createTask();

      const res = await request(app).get(`/api/tasks/${task.id}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: task.id, title: 'Llamar al flete' });
    });

    it('answers 404 for a missing task', async () => {
      expect((await request(app).get(`/api/tasks/${MISSING_ID}`)).status).toBe(404);
    });
  });

  describe('PATCH /api/tasks/:id', () => {
    it('moves a task between Kanban columns', async () => {
      const task = await createTask();

      const res = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'IN_PROGRESS' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'IN_PROGRESS', title: 'Llamar al flete' });
    });

    it('marks a content edit as manual, but not a status move', async () => {
      const task = await createTask();
      expect((await request(app).get(`/api/tasks/${task.id}`)).body.manuallyEditedAt).toBeNull();

      const moved = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'COMPLETED' });
      const edited = await request(app).patch(`/api/tasks/${task.id}`).send({ title: 'Llamar al flete hoy' });

      expect(moved.body.manuallyEditedAt).toBeNull();
      expect(edited.body.manuallyEditedAt).toEqual(expect.any(String));
      expect(Number.isNaN(Date.parse(edited.body.manuallyEditedAt))).toBe(false);
    });

    it('updates only the fields sent and clears fields sent as null', async () => {
      const task = await createTask({ title: 'T', dueDate: '2026-11-26', dueTime: '09:30', priority: 'LOW' });

      const res = await request(app).patch(`/api/tasks/${task.id}`).send({ dueTime: null, priority: 'HIGH' });

      expect(res.body).toMatchObject({ title: 'T', dueDate: '2026-11-26', dueTime: null, priority: 'HIGH' });
    });

    it('rejects an empty body', async () => {
      const task = await createTask();

      const res = await request(app).patch(`/api/tasks/${task.id}`).send({});

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toBe('Provide at least one field to update');
    });

    it('rejects a null title', async () => {
      const task = await createTask();

      const res = await request(app).patch(`/api/tasks/${task.id}`).send({ title: null });

      expect(res.status).toBe(400);
    });

    it("answers 404 and leaves another user's task untouched", async () => {
      const theirs = repository.addProject(OTHER_USER_ID);
      const task = await repository.create({
        projectId: theirs,
        title: 'Theirs',
        description: null,
        dueDate: null,
        dueTime: null,
        status: 'PENDING',
        priority: null,
        source: 'MANUAL',
      });

      const res = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'COMPLETED' });

      expect(res.status).toBe(404);
      expect((await repository.findById(OTHER_USER_ID, task.id))?.status).toBe('PENDING');
    });
  });

  describe('DELETE /api/tasks/:id', () => {
    it('deletes the task', async () => {
      const task = await createTask();

      expect((await request(app).delete(`/api/tasks/${task.id}`)).status).toBe(204);
      expect((await request(app).get(`/api/tasks/${task.id}`)).status).toBe(404);
    });

    it('answers 404 for a missing task', async () => {
      expect((await request(app).delete(`/api/tasks/${MISSING_ID}`)).status).toBe(404);
    });
  });

  describe('task links', () => {
    const PREVIOUS_FIELDS = [
      'createdAt',
      'description',
      'dueDate',
      'dueTime',
      'id',
      'manuallyEditedAt',
      'priority',
      'projectId',
      'source',
      'status',
      'title',
      'updatedAt',
    ];

    it('keeps every previous field on every task response and adds an empty links list', async () => {
      const created = await request(app).post(`/api/projects/${projectId}/tasks`).send({ title: 'Flete' });
      const id = (created.body as { id: string }).id;
      const responses = [
        created.body,
        (await request(app).get(`/api/tasks/${id}`)).body,
        (await request(app).get(`/api/projects/${projectId}/tasks`)).body.data[0],
        (await request(app).patch(`/api/tasks/${id}`).send({ status: 'COMPLETED' })).body,
      ];

      for (const body of responses) {
        expect(Object.keys(body).sort()).toEqual([...PREVIOUS_FIELDS, 'links'].sort());
        expect(body).toMatchObject({ id, projectId, title: 'Flete', source: 'MANUAL', links: [] });
      }
    });

    it('lists the note links of a task in creation order', async () => {
      const task = await createTask();
      const first = repository.addNote(TEST_USER_ID);
      const second = repository.addNote(TEST_USER_ID);
      repository.link(second, task.id, 'llamar al flete mañana');
      repository.link(first, task.id, 'flete');

      const res = await request(app).get(`/api/tasks/${task.id}`);

      expect(res.body.links).toEqual([
        { noteId: second, sourceExcerpt: 'llamar al flete mañana' },
        { noteId: first, sourceExcerpt: 'flete' },
      ]);
    });
  });

  describe('GET /api/notes/:id/tasks', () => {
    it('returns only the tasks linked to the note, with their links', async () => {
      const noteId = repository.addNote(TEST_USER_ID);
      const otherNote = repository.addNote(TEST_USER_ID);
      const linked = await createTask({ title: 'Linked' });
      await createTask({ title: 'Manual' });
      const elsewhere = await createTask({ title: 'Other note' });
      repository.link(noteId, linked.id, 'linked text');
      repository.link(otherNote, elsewhere.id, 'other text');

      const res = await request(app).get(`/api/notes/${noteId}/tasks`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        id: linked.id,
        title: 'Linked',
        links: [{ noteId, sourceExcerpt: 'linked text' }],
      });
    });

    it('returns an empty list for a note without linked tasks', async () => {
      const noteId = repository.addNote(TEST_USER_ID);

      const res = await request(app).get(`/api/notes/${noteId}/tasks`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: [] });
    });

    it("answers 404 for a missing note and for another user's note", async () => {
      const foreign = repository.addNote(OTHER_USER_ID);

      const missing = await request(app).get(`/api/notes/${MISSING_ID}/tasks`);
      const hidden = await request(app).get(`/api/notes/${foreign}/tasks`);

      expect(missing.status).toBe(404);
      expect(hidden.status).toBe(404);
      expect(hidden.body.error.code).toBe('NOT_FOUND');
    });

    it('rejects a note id that is not a UUID', async () => {
      expect((await request(app).get('/api/notes/nope/tasks')).status).toBe(400);
    });
  });
});
