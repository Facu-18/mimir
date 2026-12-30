import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AnalysisContext, AnalysisRepository } from '../../src/modules/ai/domain/analysis.js';
import { createAiModule } from '../../src/modules/ai/index.js';
import { FakeAiProvider } from '../support/fake-ai-provider.js';
import { createTestApp } from '../support/test-app.js';

const NOTE_ID = '00000000-0000-4000-8000-0000000000aa';

/** Minimal repository: the full persistence behavior is covered by the Postgres tests. */
class StubAnalysisRepository implements AnalysisRepository {
  context: AnalysisContext | null = null;
  readonly failures: string[] = [];

  async loadContext() {
    return this.context;
  }
  readonly marked: number[] = [];
  async markAnalyzed(_noteId: string, revision: number) {
    this.marked.push(revision);
  }
  async startRun() {
    return 'run-1';
  }
  async failRun(_runId: string, error: string) {
    this.failures.push(error);
  }
  async apply() {
    return { status: 'applied' as const, created: 1, updated: 0, suggested: 0, ideas: 1 };
  }
}

function contextAt(revision: number): AnalysisContext {
  return {
    note: { id: NOTE_ID, projectId: 'p', content: 'llamar al flete', revision, lastAnalyzedRevision: null, editedAt: new Date() },
    timezone: 'UTC',
    currentHash: 'h',
    lastAnalyzedHash: null,
    linkedTasks: [],
    otherTasks: [],
    pendingSuggestions: [],
    ideas: [],
  };
}

describe('POST /api/notes/:id/analyze', () => {
  let repository: StubAnalysisRepository;
  let provider: FakeAiProvider;
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    repository = new StubAnalysisRepository();
    provider = new FakeAiProvider();
    app = createTestApp({ modules: [createAiModule({ analyses: repository, provider })] });
  });

  it('returns the applied outcome', async () => {
    repository.context = contextAt(1);

    const res = await request(app).post(`/api/notes/${NOTE_ID}/analyze`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'applied', runId: 'run-1', revision: 1, created: 1, updated: 0, suggested: 0, ideas: 1 });
  });

  it('returns a skipped outcome for an empty note', async () => {
    repository.context = contextAt(0);

    const res = await request(app).post(`/api/notes/${NOTE_ID}/analyze`);

    expect(res.body).toEqual({ status: 'skipped', reason: 'empty', revision: 0 });
    expect(provider.prompts).toHaveLength(0);
  });

  it('skips a note that was cleared, so its tasks get no unlink suggestions', async () => {
    repository.context = { ...contextAt(3), note: { ...contextAt(3).note, content: '  \n\n ' } };

    const res = await request(app).post(`/api/notes/${NOTE_ID}/analyze`);

    expect(res.body).toEqual({ status: 'skipped', reason: 'empty', revision: 3 });
    expect(provider.prompts).toHaveLength(0);
    expect(repository.marked).toEqual([3]);
  });

  it('answers 502 with the run id when the provider fails', async () => {
    repository.context = contextAt(1);
    provider.fail('Anthropic API error 401: invalid x-api-key');

    const res = await request(app).post(`/api/notes/${NOTE_ID}/analyze`);

    expect(res.status).toBe(502);
    expect(res.body.error).toMatchObject({ code: 'AI_PROVIDER_ERROR', details: { runId: 'run-1' } });
    expect(repository.failures).toEqual(['Anthropic API error 401: invalid x-api-key']);
  });

  it('answers 404 for a missing note and 400 for an invalid id', async () => {
    expect((await request(app).post(`/api/notes/${NOTE_ID}/analyze`)).status).toBe(404);
    expect((await request(app).post('/api/notes/nope/analyze')).status).toBe(400);
  });

  describe('POST /api/notes/:id/instruct', () => {
    const body = { selection: 'llamar al flete', instruction: 'Ponele fecha', baseRevision: 1 };

    it('returns the applied outcome with an empty scope when the fragment has no task', async () => {
      repository.context = contextAt(1);

      const res = await request(app).post(`/api/notes/${NOTE_ID}/instruct`).send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: 'applied',
        runId: 'run-1',
        revision: 1,
        scope: [],
        created: 1,
        updated: 0,
        suggested: 0,
        selectionRewrite: null,
      });
      expect(provider.prompts[0]?.user).toContain('<instruction>\nPonele fecha\n</instruction>');
    });

    it('validates the body', async () => {
      const res = await request(app).post(`/api/notes/${NOTE_ID}/instruct`).send({ selection: '', instruction: '  ' });

      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['baseRevision', 'instruction', 'selection']);
    });

    it('answers 409 with the current revision for a stale selection', async () => {
      repository.context = contextAt(2);

      const res = await request(app).post(`/api/notes/${NOTE_ID}/instruct`).send(body);

      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'REVISION_CONFLICT', details: { currentRevision: 2 } });
      expect(provider.prompts).toHaveLength(0);
    });

    it('answers 422 when the selected text is not in the note', async () => {
      repository.context = contextAt(1);

      const res = await request(app).post(`/api/notes/${NOTE_ID}/instruct`).send({ ...body, selection: 'comprar cajas' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('SELECTION_NOT_FOUND');
    });
  });

  it('answers 409 while the same note is being analyzed', async () => {
    repository.context = contextAt(1);
    let release!: () => void;
    provider.beforeReply = () => new Promise<void>((resolve) => (release = resolve));

    const first = request(app).post(`/api/notes/${NOTE_ID}/analyze`).then((r) => r);
    await expect.poll(() => provider.prompts.length).toBe(1);
    const second = await request(app).post(`/api/notes/${NOTE_ID}/analyze`);
    release();

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ANALYSIS_IN_PROGRESS');
    expect((await first).status).toBe(200);
  });
});

describe('GET /api/ai/info', () => {
  it('returns the configured provider and model', async () => {
    const app = createTestApp({
      modules: [createAiModule({ analyses: new StubAnalysisRepository(), provider: new FakeAiProvider() })],
    });

    const res = await request(app).get('/api/ai/info');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ provider: 'fake', model: 'fake-model' });
  });
});
