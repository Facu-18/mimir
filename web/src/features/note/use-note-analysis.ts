'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { analysisApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { queryKeys } from '@/lib/api/query-keys';
import type { AnalysisOutcome, Task } from '@/lib/api/types';

/** How long rows added by an analysis keep their highlight. */
export const FRESH_HIGHLIGHT_MS = 2400;

export type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing' }
  | { status: 'done'; outcome: AnalysisOutcome }
  | { status: 'failed'; message: string };

export function analysisErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'AI_PROVIDER_ERROR') return 'Mimir couldn’t analyze the note';
    if (error.code === 'NETWORK_ERROR') return 'Mimir is offline';
  }
  return 'The analysis failed';
}

/**
 * Runs the note analysis (README §5) one at a time: a request made while one runs is queued
 * once. After an applied analysis it refreshes tasks, suggestions and ideas and reports the ids of the
 * tasks it added, so the inspector can highlight them.
 */
export function useNoteAnalysis({ noteId, projectId }: { noteId: string; projectId: string }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  const [freshTaskIds, setFreshTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  const runningRef = useRef(false);
  const queuedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
  }, []);

  const taskIds = useCallback(
    () => new Set((queryClient.getQueryData<Task[]>(queryKeys.tasks.byProject(projectId)) ?? []).map((task) => task.id)),
    [queryClient, projectId],
  );

  const runRef = useRef<() => Promise<void>>(async () => undefined);
  const run = useCallback(async () => {
    if (runningRef.current) {
      queuedRef.current = true;
      return;
    }
    runningRef.current = true;
    setState({ status: 'analyzing' });
    const before = taskIds();
    try {
      const outcome = await analysisApi.analyze(noteId);
      if (outcome.status === 'applied') {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.suggestions.byNote(noteId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.ideas.ofNote(noteId) }),
        ]);
        const fresh = [...taskIds()].filter((id) => !before.has(id));
        if (fresh.length > 0) {
          setFreshTaskIds(new Set(fresh));
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => setFreshTaskIds(new Set()), FRESH_HIGHLIGHT_MS);
        }
      }
      setState({ status: 'done', outcome });
    } catch (error) {
      // Another analysis of this note is already running on the server: nothing to report.
      if (error instanceof ApiError && error.code === 'ANALYSIS_IN_PROGRESS') setState({ status: 'idle' });
      else setState({ status: 'failed', message: analysisErrorMessage(error) });
    } finally {
      runningRef.current = false;
      if (queuedRef.current) {
        queuedRef.current = false;
        void runRef.current();
      }
    }
  }, [noteId, queryClient, taskIds]);

  const currentRef = useRef<Promise<void> | null>(null);
  useEffect(() => {
    runRef.current = async () => {
      // A call made while one runs only queues another; keep tracking the real run.
      const queuesOnly = runningRef.current;
      const running = run();
      if (!queuesOnly) currentRef.current = running;
      await running;
    };
  });

  const start = useCallback(() => runRef.current(), []);

  /** Resolves once no analysis (nor a queued one) is running; instructions share its server lock. */
  const whenIdle = useCallback(async () => {
    while (runningRef.current && currentRef.current) await currentRef.current;
  }, []);

  return { state, run: start, whenIdle, freshTaskIds };
}
