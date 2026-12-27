'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { tasksApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/api/query-keys';
import type { Task, TaskStatus } from '@/lib/api/types';
import { setTaskStatus } from './board-model';

interface MoveVariables {
  task: Task;
  status: TaskStatus;
}

export interface UseMoveTaskOptions {
  /** Called after a failed PATCH put the task back in its previous column. */
  onRollback?: (taskId: string) => void;
}

/**
 * Moves a task to another column. The cache changes synchronously, before the PATCH starts, so
 * the card is already in its new column when dnd-kit measures the drop target for its drop
 * animation. A failed PATCH restores only that task's previous status, so other moves made
 * meanwhile survive; settling refetches every task query either way.
 */
export function useMoveTask({ onRollback }: UseMoveTaskOptions = {}) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({ task, status }: MoveVariables) => tasksApi.update(task.id, { status }),
    onSuccess: (updated) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(updated.projectId), (list) =>
        list?.map((task) => (task.id === updated.id ? updated : task)),
      );
    },
    onError: (_error, { task }) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list ? setTaskStatus(list, task.id, task.status) : list,
      );
      onRollback?.(task.id);
    },
    // Every task query, not only the project's list: note inspectors and the task list show
    // the same task and must see the new status too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });

  const { mutate } = mutation;
  const move = useCallback(
    (task: Task, status: TaskStatus) => {
      if (task.status === status) return;
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list ? setTaskStatus(list, task.id, status) : list,
      );
      mutate({ task, status });
    },
    [queryClient, mutate],
  );

  return { move, isPending: mutation.isPending };
}
