import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createIdeasModule } from '../../src/modules/ideas/index.js';
import { createTasksModule } from '../../src/modules/tasks/index.js';
import { InMemoryIdeaRepository } from '../support/in-memory-idea-repository.js';
import { InMemoryTaskRepository } from '../support/in-memory-task-repository.js';
import { TEST_USER_ID, createTestApp } from '../support/test-app.js';

const STRANGER_ID = '00000000-0000-4000-8000-000000000002';
const PROJECT_ID = '00000000-0000-4000-8000-0000000000a1';
const NOTE_ID = '00000000-0000-4000-8000-0000000000aa';

describe('Ideas API', () => {
  let tasks: InMemoryTaskRepository;
  let ideas: InMemoryIdeaRepository;
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    tasks = new InMemoryTaskRepository();
    ideas = new InMemoryIdeaRepository(tasks);
    ideas.addNote(TEST_USER_ID, PROJECT_ID, NOTE_ID);
    app = createTestApp({ modules: [createIdeasModule(ideas), createTasksModule(tasks)] });
  });

  it('lists kept ideas by default', async () => {
    const kept = ideas.addIdea(NOTE_ID, 'Probar una vista más compacta del panel.', 'Idea: probar una vista más compacta del panel.');
    ideas.addIdea(NOTE_ID, 'Usar colores', 'quizás usar colores', 'DISMISSED');

    const res = await request(app).get(`/api/notes/${NOTE_ID}/ideas`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          id: kept.id,
          noteId: NOTE_ID,
          text: 'Probar una vista más compacta del panel.',
          sourceExcerpt: 'Idea: probar una vista más compacta del panel.',
          status: 'KEPT',
          taskId: null,
          createdAt: kept.createdAt.toISOString(),
          updatedAt: kept.updatedAt.toISOString(),
        },
      ],
    });
  });

  it('filters ideas by status and rejects an unknown status', async () => {
    ideas.addIdea(NOTE_ID, 'Probar algo', 'probar algo nuevo');
    ideas.addIdea(NOTE_ID, 'Usar colores', 'quizás usar colores', 'DISMISSED');

    const res = await request(app).get(`/api/notes/${NOTE_ID}/ideas?status=DISMISSED`);
    const invalid = await request(app).get(`/api/notes/${NOTE_ID}/ideas?status=PENDING`);

    expect(res.body.data.map((idea: { text: string }) => idea.text)).toEqual(['Usar colores']);
    expect(invalid.status).toBe(400);
  });

  it("answers 404 for a missing note or another user's note", async () => {
    const strangerApp = createTestApp({ modules: [createIdeasModule(ideas)], userId: STRANGER_ID });

    expect((await request(strangerApp).get(`/api/notes/${NOTE_ID}/ideas`)).status).toBe(404);
    expect((await request(app).get('/api/notes/00000000-0000-4000-8000-0000000000ff/ideas')).status).toBe(404);
  });

  it('converts a kept idea into a manual task linked to the note', async () => {
    const idea = ideas.addIdea(NOTE_ID, 'Probar una vista más compacta del panel.', 'Idea: probar una vista más compacta del panel.');

    const res = await request(app).post(`/api/ideas/${idea.id}/convert`);

    expect(res.status).toBe(200);
    expect(res.body.idea).toMatchObject({ id: idea.id, status: 'CONVERTED', taskId: res.body.task.id });
    expect(res.body.task).toMatchObject({
      projectId: PROJECT_ID,
      title: 'Probar una vista más compacta del panel.',
      description: null,
      dueDate: null,
      dueTime: null,
      priority: null,
      status: 'PENDING',
      source: 'MANUAL',
      links: [{ noteId: NOTE_ID, sourceExcerpt: 'Idea: probar una vista más compacta del panel.' }],
    });
    const noteTasks = await request(app).get(`/api/notes/${NOTE_ID}/tasks`);
    expect(noteTasks.body.data.map((task: { id: string }) => task.id)).toEqual([res.body.task.id]);
    expect((await request(app).get(`/api/notes/${NOTE_ID}/ideas`)).body.data).toEqual([]);
  });

  it('answers 409 IDEA_RESOLVED when the idea was already converted or dismissed', async () => {
    const idea = ideas.addIdea(NOTE_ID, 'Probar algo', 'probar algo nuevo');
    await request(app).post(`/api/ideas/${idea.id}/convert`);

    const again = await request(app).post(`/api/ideas/${idea.id}/convert`);
    const dismiss = await request(app).post(`/api/ideas/${idea.id}/dismiss`);

    for (const res of [again, dismiss]) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('IDEA_RESOLVED');
    }
    expect((await request(app).get(`/api/notes/${NOTE_ID}/tasks`)).body.data).toHaveLength(1);
  });

  it("answers 404 for another user's idea and changes nothing", async () => {
    const idea = ideas.addIdea(NOTE_ID, 'Probar algo', 'probar algo nuevo');
    const strangerApp = createTestApp({ modules: [createIdeasModule(ideas)], userId: STRANGER_ID });

    expect((await request(strangerApp).post(`/api/ideas/${idea.id}/convert`)).status).toBe(404);
    expect((await request(strangerApp).post(`/api/ideas/${idea.id}/dismiss`)).status).toBe(404);
    expect((await request(app).get(`/api/notes/${NOTE_ID}/ideas`)).body.data).toHaveLength(1);
  });

  it('dismisses a kept idea without creating a task', async () => {
    const idea = ideas.addIdea(NOTE_ID, 'Usar colores', 'quizás usar colores');

    const res = await request(app).post(`/api/ideas/${idea.id}/dismiss`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: idea.id, status: 'DISMISSED', taskId: null });
    expect((await request(app).get(`/api/notes/${NOTE_ID}/tasks`)).body.data).toEqual([]);
    expect((await request(app).post(`/api/ideas/${idea.id}/dismiss`)).status).toBe(409);
  });

  it('validates the idea id', async () => {
    expect((await request(app).post('/api/ideas/not-a-uuid/convert')).status).toBe(400);
  });
});
