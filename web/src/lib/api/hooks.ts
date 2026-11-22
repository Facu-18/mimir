'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { projectsApi, tasksApi } from './endpoints';
import { queryKeys } from './query-keys';
import type { ListProjectsFilter, Project, Task } from './types';

export function useProjects(filter: ListProjectsFilter = {}) {
  return useQuery({ queryKey: queryKeys.projects.list(filter), queryFn: () => projectsApi.list(filter) });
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
