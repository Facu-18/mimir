'use client';

import { type QueryClient, useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { notesApi, tasksApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/api/query-keys';
import type { CreateTaskInput, Note, Project, Task, UpdateTaskInput } from '@/lib/api/types';

const notesById = (results: { data?: Note[] }[]): ReadonlyMap<string, Note> =>
  new Map(results.flatMap((result) => result.data ?? []).map((note) => [note.id, note]));

/** Every note of several projects, by id, to name the note a task came from. */
export function useNotesOfProjects(projects: readonly Pick<Project, 'id'>[]): ReadonlyMap<string, Note> {
  return useQueries({
    queries: projects.map((project) => ({
      queryKey: queryKeys.notes.byProject(project.id),
      queryFn: () => notesApi.listByProject(project.id),
    })),
    // A stable function, so React Query recombines only when a result changes.
    combine: notesById,
  });
}

function replaceTask(client: QueryClient, task: Task) {
  client.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
    list?.map((item) => (item.id === task.id ? task : item)),
  );
}

interface UpdateVariables {
  task: Task;
  input: UpdateTaskInput;
}

/**
 * Edits one task. The list changes at once (so a new date moves the row to its group while the
 * PATCH runs); a failure puts the task back as it was. Settling refreshes every task query, so the
 * board and the note inspectors see the edit too.
 */
export function useUpdateTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ task, input }: UpdateVariables) => tasksApi.update(task.id, input),
    onMutate: ({ task, input }) => replaceTask(client, { ...task, ...input }),
    onSuccess: (updated) => replaceTask(client, updated),
    onError: (_error, { task }) => replaceTask(client, task),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });
}

/** Deletes a task and drops it from the list, which collapses its row. */
export function useDeleteTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (task: Task) => tasksApi.remove(task.id),
    onSuccess: (_data, task) => {
      client.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list?.filter((item) => item.id !== task.id),
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });
}

/** Creates a manual task in a project and adds it to that project's list. */
export function useCreateTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, input }: { projectId: string; input: CreateTaskInput }) => tasksApi.create(projectId, input),
    onSuccess: (task) => {
      client.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) => (list ? [...list, task] : list));
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });
}
