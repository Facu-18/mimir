'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { tasksApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/api/query-keys';
import type { Task } from '@/lib/api/types';
import { setTaskDueDate } from './calendar-model';

interface RescheduleVariables {
  task: Task;
  dueDate: string;
}

export interface UseRescheduleTaskOptions {
  /** Called after a failed PATCH put the task back on its previous day. */
  onRollback?: (task: Task) => void;
}

/**
 * Moves a task to another calendar day. The cache changes before the PATCH starts, so the chip
 * is already on its new day when the drop ends. A failed PATCH restores only that task's
 * previous date, so other moves made meanwhile survive; settling refetches every task query.
 * The PATCH carries only `dueDate`, so the time and every other field stay as they are.
 */
export function useRescheduleTask({ onRollback }: UseRescheduleTaskOptions = {}) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({ task, dueDate }: RescheduleVariables) => tasksApi.update(task.id, { dueDate }),
    onSuccess: (updated) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(updated.projectId), (list) =>
        list?.map((task) => (task.id === updated.id ? updated : task)),
      );
    },
    onError: (_error, { task }) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list ? setTaskDueDate(list, task.id, task.dueDate) : list,
      );
      onRollback?.(task);
    },
    // Every task query: the board, the task list and note inspectors show the same task.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });

  const { mutate } = mutation;
  const reschedule = useCallback(
    (task: Task, dueDate: string) => {
      if (task.dueDate === dueDate) return;
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list ? setTaskDueDate(list, task.id, dueDate) : list,
      );
      mutate({ task, dueDate });
    },
    [queryClient, mutate],
  );

  return { reschedule };
}
