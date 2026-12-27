import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  ResolveResult,
  Suggestion,
  SuggestionRepository,
  SuggestionStatus,
} from '../../src/modules/suggestions/domain/suggestion.js';
import { createSuggestionsModule } from '../../src/modules/suggestions/index.js';
import { createTestApp } from '../support/test-app.js';

const NOTE_ID = '00000000-0000-4000-8000-0000000000aa';
const SUGGESTION_ID = '00000000-0000-4000-8000-0000000000bb';

const SUGGESTION: Suggestion = {
  id: SUGGESTION_ID,
  noteId: NOTE_ID,
  taskId: null,
  taskTitle: null,
  kind: 'REVIEW',
  changes: null,
  reason: 'Posible duplicado',
  sourceExcerpt: null,
  status: 'PENDING',
  createdAt: new Date('2026-11-22T12:00:00.000Z'),
  resolvedAt: null,
};

/** Persistence is covered by the Postgres tests; this pins the HTTP contract. */
class StubSuggestionRepository implements SuggestionRepository {
  noteFound = true;
  result: ResolveResult = { status: 'not_found' };
  listedStatus: SuggestionStatus | null = null;

  async noteExists() {
    return this.noteFound;
  }
  async listByNote(_userId: string, _noteId: string, status: SuggestionStatus) {
    this.listedStatus = status;
    return [SUGGESTION];
  }
  async resolve() {
    return this.result;
  }
}

describe('Suggestions API', () => {
  let repository: StubSuggestionRepository;
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    repository = new StubSuggestionRepository();
    app = createTestApp({ modules: [createSuggestionsModule(repository)] });
  });

  it('lists pending suggestions by default', async () => {
    const res = await request(app).get(`/api/notes/${NOTE_ID}/suggestions`);

    expect(res.status).toBe(200);
    expect(repository.listedStatus).toBe('PENDING');
    expect(res.body.data).toEqual([
      { ...SUGGESTION, createdAt: '2026-11-22T12:00:00.000Z', resolvedAt: null },
    ]);
  });

  it('filters by status and rejects an unknown one', async () => {
    await request(app).get(`/api/notes/${NOTE_ID}/suggestions?status=ACCEPTED`);
    expect(repository.listedStatus).toBe('ACCEPTED');

    expect((await request(app).get(`/api/notes/${NOTE_ID}/suggestions?status=DONE`)).status).toBe(400);
  });

  it('answers 404 for a missing note', async () => {
    repository.noteFound = false;

    expect((await request(app).get(`/api/notes/${NOTE_ID}/suggestions`)).status).toBe(404);
  });

  it('returns the resolved suggestion', async () => {
    repository.result = { status: 'resolved', suggestion: { ...SUGGESTION, status: 'ACCEPTED', resolvedAt: new Date('2026-11-22T13:00:00.000Z') } };

    const res = await request(app).post(`/api/suggestions/${SUGGESTION_ID}/accept`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ACCEPTED', resolvedAt: '2026-11-22T13:00:00.000Z' });
  });

  it('answers 409 when already resolved and 404 when missing', async () => {
    repository.result = { status: 'already_resolved' };
    const resolved = await request(app).post(`/api/suggestions/${SUGGESTION_ID}/reject`);
    repository.result = { status: 'not_found' };
    const missing = await request(app).post(`/api/suggestions/${SUGGESTION_ID}/accept`);

    expect(resolved.status).toBe(409);
    expect(resolved.body.error.code).toBe('SUGGESTION_RESOLVED');
    expect(missing.status).toBe(404);
  });
});
