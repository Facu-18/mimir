import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_DELAY_MS, useNoteAutosave } from './use-note-autosave';

const NOTE_ID = 'n1';

function note(content: string, revision: number) {
  return {
    id: NOTE_ID,
    projectId: 'p1',
    title: null,
    content,
    revision,
    lastAnalyzedRevision: null,
    createdAt: '2026-11-19T10:00:00.000Z',
    updatedAt: '2026-11-19T10:42:00.000Z',
  };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type Handler = (url: string, init: RequestInit | undefined) => Response;

function stubFetch(handler: Handler) {
  const fetchMock = vi.fn<typeof fetch>((input, init) => Promise.resolve(handler(String(input), init)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function puts(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PUT')
    .map(([, init]) => JSON.parse(String(init?.body)) as { content: string; baseRevision: number });
}

function setup(onContentSaved = vi.fn()) {
  const hook = renderHook(() =>
    useNoteAutosave({ noteId: NOTE_ID, initialContent: 'Hola', initialRevision: 3, onContentSaved }),
  );
  return { hook, onContentSaved };
}

/** Lets pending promise chains (fetch, json) settle under fake timers. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useNoteAutosave', () => {
  it('saves 10 s after the last edit, not before, with the base revision', async () => {
    const fetchMock = stubFetch(() => json(200, { ...note('Hola mundo', 4), changed: true }));
    const { hook, onContentSaved } = setup();

    act(() => hook.result.current.setContent('Hola m'));
    await act(async () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1000));
    act(() => hook.result.current.setContent('Hola mundo'));
    await act(async () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1));
    expect(puts(fetchMock)).toHaveLength(0);

    await act(async () => vi.advanceTimersByTime(1));
    await settle();

    expect(puts(fetchMock)).toEqual([{ content: 'Hola mundo', baseRevision: 3 }]);
    expect(hook.result.current.saveState).toBe('saved');
    expect(hook.result.current.revision).toBe(4);
    expect(onContentSaved).toHaveBeenCalledTimes(1);
  });

  it('waits for the delay it is given, and picks up a new delay for the next edit', async () => {
    const fetchMock = stubFetch(() => json(200, { ...note('Hola mundo', 4), changed: true }));
    const hook = renderHook(({ delayMs }) => useNoteAutosave({ noteId: NOTE_ID, initialContent: 'Hola', initialRevision: 3, delayMs }), {
      initialProps: { delayMs: 30_000 },
    });

    act(() => hook.result.current.setContent('Hola mundo'));
    await act(async () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS));
    expect(puts(fetchMock)).toHaveLength(0);
    await act(async () => vi.advanceTimersByTime(20_000));
    await settle();
    expect(puts(fetchMock)).toHaveLength(1);

    hook.rerender({ delayMs: 5_000 });
    act(() => hook.result.current.setContent('Hola mundo!'));
    await act(async () => vi.advanceTimersByTime(5_000));
    await settle();
    expect(puts(fetchMock)).toHaveLength(2);
  });

  it('saves immediately on flush and skips the request when nothing changed', async () => {
    const fetchMock = stubFetch(() => json(200, { ...note('Hola!', 4), changed: true }));
    const { hook } = setup();

    let outcome: Awaited<ReturnType<typeof hook.result.current.save>> | undefined;
    await act(async () => {
      outcome = await hook.result.current.save();
    });
    expect(outcome).toEqual({ ok: true, revision: 3, changed: false });
    expect(puts(fetchMock)).toHaveLength(0);

    act(() => hook.result.current.setContent('Hola!'));
    await act(async () => {
      outcome = await hook.result.current.save();
    });
    expect(outcome).toEqual({ ok: true, revision: 4, changed: true });
    expect(puts(fetchMock)).toEqual([{ content: 'Hola!', baseRevision: 3 }]);
  });

  it('on 409 refetches the note, keeps the typed text, and saves it on the new revision', async () => {
    const fetchMock = stubFetch((url, init) => {
      if (init?.method === 'GET') return json(200, note('Server text', 7));
      const body = JSON.parse(String(init?.body)) as { baseRevision: number };
      if (body.baseRevision === 3) {
        return json(409, { error: { code: 'REVISION_CONFLICT', message: 'changed', details: { currentRevision: 7 } } });
      }
      return json(200, { ...note('My typed text', 8), changed: true });
    });
    const { hook } = setup();

    act(() => hook.result.current.setContent('My typed text'));
    await act(async () => {
      await hook.result.current.save();
    });

    expect(fetchMock.mock.calls.some(([url, init]) => url === `/api/notes/${NOTE_ID}` && init?.method === 'GET')).toBe(true);
    expect(puts(fetchMock)).toEqual([
      { content: 'My typed text', baseRevision: 3 },
      { content: 'My typed text', baseRevision: 7 },
    ]);
    expect(hook.result.current.content).toBe('My typed text');
    expect(hook.result.current.revision).toBe(8);
    expect(hook.result.current.saveState).toBe('saved');
  });

  it('keeps the text and reports an error when the save fails', async () => {
    stubFetch(() => json(500, { error: { code: 'INTERNAL', message: 'boom' } }));
    const { hook, onContentSaved } = setup();

    act(() => hook.result.current.setContent('Do not lose me'));
    let outcome: Awaited<ReturnType<typeof hook.result.current.save>> | undefined;
    await act(async () => {
      outcome = await hook.result.current.save();
    });

    expect(outcome).toEqual({ ok: false });
    expect(hook.result.current.content).toBe('Do not lose me');
    expect(hook.result.current.saveState).toBe('error');
    expect(hook.result.current.dirty).toBe(true);
    expect(onContentSaved).not.toHaveBeenCalled();
  });

  it('does not call onContentSaved when the server reports no change', async () => {
    stubFetch(() => json(200, { ...note('Hola ', 3), changed: false }));
    const { hook, onContentSaved } = setup();

    act(() => hook.result.current.setContent('Hola '));
    await act(async () => {
      await hook.result.current.save();
    });

    expect(onContentSaved).not.toHaveBeenCalled();
  });
});
