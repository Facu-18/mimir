'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { aiApi, authApi, ideasApi, notesApi, projectsApi, tasksApi } from './endpoints';
import { queryKeys } from './query-keys';
import type { ListProjectsFilter, Project, Task } from './types';

export function useProjects(filter: ListProjectsFilter = {}) {
  return useQuery({ queryKey: queryKeys.projects.list(filter), queryFn: () => projectsApi.list(filter) });
}

/** The tasks linked to one note (not every project task). */
export function useNoteTasks(noteId: string) {
  return useQuery({ queryKey: queryKeys.tasks.byNote(noteId), queryFn: () => notesApi.tasks(noteId) });
}

/** The ideas the analysis kept for one note (KEPT only). */
export function useNoteIdeas(noteId: string) {
  return useQuery({ queryKey: queryKeys.ideas.byNote(noteId), queryFn: () => ideasApi.list(noteId) });
}

/** The signed-in user; a 401 means signed out (4xx is never retried). */
export function useMe() {
  return useQuery({ queryKey: queryKeys.auth.me, queryFn: () => authApi.me(), staleTime: Infinity });
}

/** Public auth switches (is sign-up open?); they change only with a server restart. */
export function useAuthOptions() {
  return useQuery({ queryKey: queryKeys.auth.options, queryFn: () => authApi.options(), staleTime: Infinity });
}

/** The configured AI provider and model; it changes only with a server restart. */
export function useAiInfo() {
  return useQuery({ queryKey: queryKeys.ai.info, queryFn: () => aiApi.info(), staleTime: Infinity });
}

/** Tasks of several projects at once; the API has no cross-project task endpoint. */
export function useTasksOfProjects(projects: readonly Pick<Project, 'id'>[]) {
  return useQueries({
    queries: projects.map((project) => ({
      queryKey: queryKeys.tasks.byProject(project.id),
      queryFn: () => tasksApi.listByProject(project.id),
    })),
    combine: (results) => ({
      tasks: results.flatMap((result): Task[] => result.data ?? []),
      isPending: results.some((result) => result.isPending),
    }),
  });
}
