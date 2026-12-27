import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/api/query-keys';
import type { Task } from '@/lib/api/types';
import { useMoveTask } from './use-move-task';

const task: Task = {
  id: 't1',
  projectId: 'p1',
  title: 'Cargar productos en la tienda',
  description: null,
  dueDate: '2026-11-26',
  dueTime: null,
  status: 'PENDING',
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
};
const other: Task = { ...task, id: 't2', title: 'Other' };
const key = queryKeys.tasks.byProject('p1');

function setup(respond: (init: RequestInit | undefined) => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>((_input, init) => Promise.resolve(respond(init)));
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  client.setQueryData<Task[]>(key, [task, other]);
  const onRollback = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useMoveTask({ onRollback }), { wrapper });
  const statusOf = (id: string) => client.getQueryData<Task[]>(key)?.find((t) => t.id === id)?.status;
  return { fetchMock, client, onRollback, result, statusOf };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('useMoveTask', () => {
  it('moves the card at once and sends PATCH /api/tasks/:id with the new status', async () => {
    let resolve: (response: Response) => void = () => undefined;
    const { fetchMock, onRollback, result, statusOf } = setup(() => new Promise<Response>((r) => (resolve = r)));

    act(() => result.current.move(task, 'IN_PROGRESS'));

    // Optimistic: the cache changed before the server answered.
    expect(statusOf('t1')).toBe('IN_PROGRESS');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(String(patch?.[0])).toBe('/api/tasks/t1');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ status: 'IN_PROGRESS' });

    resolve(json({ ...task, status: 'IN_PROGRESS', updatedAt: '2026-11-22T12:00:00.000Z' }));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(statusOf('t1')).toBe('IN_PROGRESS');
    expect(onRollback).not.toHaveBeenCalled();
  });

  it('puts the task back in its column and reports the rollback when PATCH fails', async () => {
    const { onRollback, result, statusOf } = setup((init) =>
      init?.method === 'PATCH'
        ? json({ error: { code: 'INTERNAL', message: 'boom' } }, 500)
        : json({ data: [task, other] }),
    );

    act(() => result.current.move(task, 'COMPLETED'));
    expect(statusOf('t1')).toBe('COMPLETED');

    await waitFor(() => expect(onRollback).toHaveBeenCalledWith('t1'));
    expect(statusOf('t1')).toBe('PENDING');
  });

  it('keeps another task moved meanwhile when one move is rolled back', async () => {
    const { result, statusOf, onRollback } = setup((init) => {
      if (init?.method !== 'PATCH') return json({ data: [task, { ...other, status: 'COMPLETED' }] });
      const body = JSON.parse(String(init.body)) as { status: string };
      return body.status === 'IN_PROGRESS'
        ? json({ error: { code: 'INTERNAL', message: 'boom' } }, 500)
        : json({ ...other, status: 'COMPLETED' });
    });

    act(() => {
      result.current.move(task, 'IN_PROGRESS');
      result.current.move(other, 'COMPLETED');
    });

    await waitFor(() => expect(onRollback).toHaveBeenCalledWith('t1'));
    expect(statusOf('t1')).toBe('PENDING');
    expect(statusOf('t2')).toBe('COMPLETED');
  });

  it('invalidates every task query, so note inspectors and the list refresh after a move', async () => {
    const { client, result } = setup((init) =>
      init?.method === 'PATCH' ? json({ ...task, status: 'IN_PROGRESS' }) : json({ data: [task, other] }),
    );
    const noteKey = queryKeys.tasks.byNote('n1');
    client.setQueryData<Task[]>(noteKey, [task]);

    act(() => result.current.move(task, 'IN_PROGRESS'));

    await waitFor(() => expect(result.current.isPending).toBe(false));
    await waitFor(() => expect(client.getQueryState(noteKey)?.isInvalidated).toBe(true));
  });

  it('sends nothing when the task already has that status', () => {
    const { fetchMock, result } = setup(() => json({}));
    act(() => result.current.move(task, 'PENDING'));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
