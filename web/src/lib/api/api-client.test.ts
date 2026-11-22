import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiApi, analysisApi, notesApi, projectsApi, suggestionsApi, tasksApi } from './endpoints';
import { ApiError } from './http';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof stubFetch>) {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  return { url, init, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
}

const project = {
  id: 'p1',
  name: 'Personal notes',
  description: null,
  emoji: '📝',
  isFavorite: true,
  archivedAt: null,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:42:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API client requests', () => {
  it('lists projects from the same-origin API and unwraps the data envelope', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { data: [project] }));

    await expect(projectsApi.list()).resolves.toEqual([project]);

    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/projects');
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
  });

  it('passes the archived filter as a query string', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { data: [] }));

    await projectsApi.list({ archived: false });

    expect(lastCall(fetchMock).url).toBe('/api/projects?archived=false');
  });

  it('sends JSON bodies with the right method and content type', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { ...project, isFavorite: false }));

    await projectsApi.update('p1', { isFavorite: false, archived: true });

    const { url, init, body } = lastCall(fetchMock);
    expect(url).toBe('/api/projects/p1');
    expect(init?.method).toBe('PATCH');
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(body).toEqual({ isFavorite: false, archived: true });
  });

  it('saves note content with its base revision', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { id: 'n1', revision: 4, changed: true }));

    await notesApi.saveContent('n1', { content: 'Mañana…', baseRevision: 3 });

    const { url, init, body } = lastCall(fetchMock);
    expect(url).toBe('/api/notes/n1/content');
    expect(init?.method).toBe('PUT');
    expect(body).toEqual({ content: 'Mañana…', baseRevision: 3 });
  });

  it('renames a note with PATCH and a nullable title', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { id: 'n1', title: null }));

    await notesApi.rename('n1', null);

    const { url, init, body } = lastCall(fetchMock);
    expect(url).toBe('/api/notes/n1');
    expect(init?.method).toBe('PATCH');
    expect(body).toEqual({ title: null });
  });

  it('filters project tasks by status', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { data: [] }));

    await tasksApi.listByProject('p1', { status: 'IN_PROGRESS' });

    expect(lastCall(fetchMock).url).toBe('/api/projects/p1/tasks?status=IN_PROGRESS');
  });

  it('posts analysis and instructions to the note', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { status: 'skipped', reason: 'unchanged', revision: 2 }));

    await analysisApi.analyze('n1');
    expect(lastCall(fetchMock)).toMatchObject({ url: '/api/notes/n1/analyze', init: { method: 'POST' } });

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: 'discarded', runId: 'r1', revision: 3 }));
    await analysisApi.instruct('n1', { selection: 'jueves', selectionStart: 40, instruction: 'Move it to Friday', baseRevision: 2 });
    const { url, body } = lastCall(fetchMock);
    expect(url).toBe('/api/notes/n1/instruct');
    expect(body).toEqual({ selection: 'jueves', selectionStart: 40, instruction: 'Move it to Friday', baseRevision: 2 });
  });

  it('lists and resolves suggestions', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { data: [] }));

    await suggestionsApi.list('n1');
    expect(lastCall(fetchMock).url).toBe('/api/notes/n1/suggestions');

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: 's1', status: 'ACCEPTED' }));
    await suggestionsApi.accept('s1');
    expect(lastCall(fetchMock)).toMatchObject({ url: '/api/suggestions/s1/accept', init: { method: 'POST' } });
  });

  it('lists the tasks linked to a note and unwraps the data envelope', async () => {
    const linked = { id: 't1', title: 'Flete', links: [{ noteId: 'n1', sourceExcerpt: 'llamar al flete' }] };
    const fetchMock = stubFetch(jsonResponse(200, { data: [linked] }));

    await expect(notesApi.tasks('n1')).resolves.toEqual([linked]);
    expect(lastCall(fetchMock)).toMatchObject({ url: '/api/notes/n1/tasks', init: { method: 'GET' } });
  });

  it('reads the configured AI provider and model', async () => {
    const fetchMock = stubFetch(jsonResponse(200, { provider: 'anthropic', model: 'claude-haiku-5-5' }));

    await expect(aiApi.info()).resolves.toEqual({ provider: 'anthropic', model: 'claude-haiku-5-5' });
    expect(lastCall(fetchMock).url).toBe('/api/ai/info');
  });

  it('resolves a 204 to undefined', async () => {
    stubFetch(new Response(null, { status: 204 }));

    await expect(tasksApi.remove('t1')).resolves.toBeUndefined();
  });
});

describe('API client errors', () => {
  it('maps a validation error body to ApiError with its details', async () => {
    const details = [{ path: 'name', message: 'Name is required' }];
    stubFetch(jsonResponse(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details } }));

    const error = await projectsApi.create({ name: '' }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', message: 'Invalid request', details });
  });

  it('flags revision conflicts and not-found errors', async () => {
    stubFetch(jsonResponse(409, { error: { code: 'REVISION_CONFLICT', message: 'Stale revision' } }));
    const conflict = await notesApi.saveContent('n1', { content: 'x', baseRevision: 1 }).catch((caught: unknown) => caught);
    expect(conflict).toBeInstanceOf(ApiError);
    expect((conflict as ApiError).isRevisionConflict).toBe(true);

    stubFetch(jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Project p9 not found' } }));
    const missing = await projectsApi.get('p9').catch((caught: unknown) => caught);
    expect((missing as ApiError).isNotFound).toBe(true);
  });

  it('maps a response without an error body to HTTP_ERROR', async () => {
    stubFetch(new Response('Bad gateway', { status: 502 }));

    await expect(projectsApi.list()).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });

  it('maps a failed fetch to NETWORK_ERROR', async () => {
    stubFetch(new TypeError('Failed to fetch'));

    await expect(projectsApi.list()).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
