import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashContent } from '../../src/modules/notes/domain/content-hash.js';
import { createNotesModule } from '../../src/modules/notes/index.js';
import { InMemoryNoteRepository } from '../support/in-memory-note-repository.js';
import { TEST_USER_ID, createTestApp } from '../support/test-app.js';

const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002';
const MISSING_ID = '00000000-0000-4000-8000-0000000000ff';

describe('Notes API', () => {
  let repository: InMemoryNoteRepository;
  let app: ReturnType<typeof createTestApp>;
  let projectId: string;

  beforeEach(() => {
    repository = new InMemoryNoteRepository();
    app = createTestApp({ modules: [createNotesModule(repository)] });
    projectId = repository.addProject(TEST_USER_ID);
  });

  async function createNote(content?: string) {
    const res = await request(app)
      .post(`/api/projects/${projectId}/notes`)
      .send(content === undefined ? {} : { content });
    return res.body as { id: string; revision: number };
  }

  describe('POST /api/projects/:projectId/notes', () => {
    it('creates an empty note at revision 0 without history', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/notes`);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ projectId, content: '', revision: 0, lastAnalyzedRevision: null });
      expect(repository.revisions).toHaveLength(0);
    });

    it('stores initial content as revision 1 with its hash', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/notes`).send({ content: 'Comprar cajas' });

      expect(res.body).toMatchObject({ content: 'Comprar cajas', revision: 1 });
      expect(repository.revisions).toEqual([
        { noteId: res.body.id, revision: 1, contentHash: hashContent('Comprar cajas') },
      ]);
    });

    it('creates a note without a title as null', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/notes`).send({ content: 'x' });

      expect(res.status).toBe(201);
      expect(res.body.title).toBeNull();
    });

    it('stores a trimmed title on create, and a blank one as null', async () => {
      const titled = await request(app).post(`/api/projects/${projectId}/notes`).send({ title: '  Plan de mudanza  ' });
      const blank = await request(app).post(`/api/projects/${projectId}/notes`).send({ title: '   ' });

      expect(titled.body).toMatchObject({ title: 'Plan de mudanza', content: '', revision: 0 });
      expect(blank.body.title).toBeNull();
    });

    it('rejects a title over 200 characters', async () => {
      const res = await request(app).post(`/api/projects/${projectId}/notes`).send({ title: 'a'.repeat(201) });

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('title');
    });

    it("answers 404 for another user's project", async () => {
      const theirs = repository.addProject(OTHER_USER_ID);

      const res = await request(app).post(`/api/projects/${theirs}/notes`).send({ content: 'x' });

      expect(res.status).toBe(404);
      expect(await repository.listByProject(OTHER_USER_ID, theirs)).toHaveLength(0);
    });

    it('rejects content over the length limit', async () => {
      const res = await request(app)
        .post(`/api/projects/${projectId}/notes`)
        .send({ content: 'a'.repeat(100_001) });

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('content');
    });
  });

  describe('GET /api/projects/:projectId/notes', () => {
    it("lists the project's notes", async () => {
      await createNote('one');

      const res = await request(app).get(`/api/projects/${projectId}/notes`);

      expect(res.status).toBe(200);
      expect(res.body.data.map((n: { content: string }) => n.content)).toEqual(['one']);
    });

    it("answers 404 for another user's project", async () => {
      const res = await request(app).get(`/api/projects/${repository.addProject(OTHER_USER_ID)}/notes`);

      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/notes/:id', () => {
    it('returns the note', async () => {
      const note = await createNote('hola');

      const res = await request(app).get(`/api/notes/${note.id}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: note.id, content: 'hola', revision: 1 });
    });

    it('answers 404 for a missing note', async () => {
      expect((await request(app).get(`/api/notes/${MISSING_ID}`)).status).toBe(404);
    });
  });

  describe('PUT /api/notes/:id/content', () => {
    it('saves changed content as the next revision', async () => {
      const note = await createNote('v1');

      const res = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'v2', baseRevision: 1 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ content: 'v2', revision: 2, changed: true });
      expect(repository.revisions.map((r) => [r.revision, r.contentHash])).toEqual([
        [1, hashContent('v1')],
        [2, hashContent('v2')],
      ]);
    });

    it('does not create a revision when the content is identical', async () => {
      const note = await createNote('same');

      const res = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'same', baseRevision: 1 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ revision: 1, changed: false });
      expect(repository.revisions).toHaveLength(1);
    });

    it('treats a retry of the already-saved content as unchanged, even from an older base', async () => {
      const note = await createNote('v1');
      await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'v2', baseRevision: 1 });

      const retry = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'v2', baseRevision: 1 });

      expect(retry.status).toBe(200);
      expect(retry.body).toMatchObject({ revision: 2, changed: false });
    });

    it('rejects a save from a stale revision with 409 and the current revision', async () => {
      const note = await createNote('v1');
      await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'v2', baseRevision: 1 });

      const stale = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'other', baseRevision: 1 });

      expect(stale.status).toBe(409);
      expect(stale.body.error).toMatchObject({ code: 'REVISION_CONFLICT', details: { currentRevision: 2 } });
      expect((await request(app).get(`/api/notes/${note.id}`)).body.content).toBe('v2');
    });

    it('allows clearing the note', async () => {
      const note = await createNote('v1');

      const res = await request(app).put(`/api/notes/${note.id}/content`).send({ content: '', baseRevision: 1 });

      expect(res.body).toMatchObject({ content: '', revision: 2, changed: true });
    });

    it('requires baseRevision', async () => {
      const note = await createNote('v1');

      const res = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'v2' });

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('baseRevision');
    });

    it("answers 404 for another user's note", async () => {
      const theirs = repository.addProject(OTHER_USER_ID);
      const note = await repository.create(theirs, null);

      const res = await request(app).put(`/api/notes/${note.id}/content`).send({ content: 'x', baseRevision: 0 });

      expect(res.status).toBe(404);
      expect((await repository.findById(OTHER_USER_ID, note.id))?.content).toBe('');
    });
  });

  describe('PATCH /api/notes/:id', () => {
    it('renames the note without touching content, revision, or history', async () => {
      const note = await createNote('keep me');

      const res = await request(app).patch(`/api/notes/${note.id}`).send({ title: '  Mudanza  ' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: note.id, title: 'Mudanza', content: 'keep me', revision: 1 });
      expect(res.body).not.toHaveProperty('changed');
      expect(repository.revisions).toHaveLength(1);
    });

    it('clears the title when sent as null or blank', async () => {
      const note = await createNote('x');
      await request(app).patch(`/api/notes/${note.id}`).send({ title: 'T' });

      const cleared = await request(app).patch(`/api/notes/${note.id}`).send({ title: null });
      await request(app).patch(`/api/notes/${note.id}`).send({ title: 'T' });
      const blank = await request(app).patch(`/api/notes/${note.id}`).send({ title: '  ' });

      expect(cleared.body.title).toBeNull();
      expect(blank.body.title).toBeNull();
    });

    it('requires the title field', async () => {
      const note = await createNote('x');

      const res = await request(app).patch(`/api/notes/${note.id}`).send({});

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('title');
    });

    it("answers 404 and leaves another user's note untouched", async () => {
      const theirs = repository.addProject(OTHER_USER_ID);
      const note = await repository.create(theirs, null);

      const res = await request(app).patch(`/api/notes/${note.id}`).send({ title: 'Hijacked' });

      expect(res.status).toBe(404);
      expect((await repository.findById(OTHER_USER_ID, note.id))?.title).toBeNull();
    });
  });

  describe('DELETE /api/notes/:id', () => {
    it('deletes the note', async () => {
      const note = await createNote('bye');

      expect((await request(app).delete(`/api/notes/${note.id}`)).status).toBe(204);
      expect((await request(app).get(`/api/notes/${note.id}`)).status).toBe(404);
    });

    it('answers 404 for a missing note', async () => {
      expect((await request(app).delete(`/api/notes/${MISSING_ID}`)).status).toBe(404);
    });
  });

  describe("POST /api/notes/:id/reset", () => {
    it("empties the note as a new revision and reports the deleted tasks", async () => {
      const note = await createNote("El jueves limpiar la pc");

      const res = await request(app).post(`/api/notes/${note.id}/reset`).send({ baseRevision: 1 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: note.id, content: "", revision: 2, lastAnalyzedRevision: 2, deletedTasks: 0 });
      expect(repository.revisions.at(-1)).toEqual({ noteId: note.id, revision: 2, contentHash: hashContent("") });
    });

    it("rejects a stale revision with 409 and changes nothing", async () => {
      const note = await createNote("v1");
      await request(app).put(`/api/notes/${note.id}/content`).send({ content: "v2", baseRevision: 1 });

      const stale = await request(app).post(`/api/notes/${note.id}/reset`).send({ baseRevision: 1 });

      expect(stale.status).toBe(409);
      expect(stale.body.error).toMatchObject({ code: "REVISION_CONFLICT", details: { currentRevision: 2 } });
      expect((await request(app).get(`/api/notes/${note.id}`)).body.content).toBe("v2");
    });

    it("validates baseRevision and answers 404 for a missing note", async () => {
      const note = await createNote("v1");
      expect((await request(app).post(`/api/notes/${note.id}/reset`).send({})).status).toBe(400);
      expect((await request(app).post(`/api/notes/${MISSING_ID}/reset`).send({ baseRevision: 1 })).status).toBe(404);
    });
  });
});
