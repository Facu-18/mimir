'use client';

import { type QueryClient, useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { routes } from '@/features/shell/navigation';
import { notesApi, projectsApi, tasksApi } from '@/lib/api/endpoints';
import { useProjects } from '@/lib/api/hooks';
import { queryKeys } from '@/lib/api/query-keys';
import type { Note, Project, Task } from '@/lib/api/types';

export interface ProjectStats {
  /** Undefined until the project's tasks are loaded. */
  tasks: Task[] | undefined;
  /** Undefined until the project's notes are loaded. */
  notes: Note[] | undefined;
}

/**
 * Every project (active and archived) with its tasks and notes. The projects query shares its key
 * with the sidebar, and the per-project queries share theirs with the other screens.
 */
export function useProjectsGallery() {
  const projectsQuery = useProjects();
  const projects = projectsQuery.data ?? [];

  const tasks = useQueries({
    queries: projects.map((project) => ({
      queryKey: queryKeys.tasks.byProject(project.id),
      queryFn: () => tasksApi.listByProject(project.id),
    })),
  });
  const notes = useQueries({
    queries: projects.map((project) => ({
      queryKey: queryKeys.notes.byProject(project.id),
      queryFn: () => notesApi.listByProject(project.id),
    })),
  });

  const stats = new Map<string, ProjectStats>();
  projects.forEach((project, index) => {
    stats.set(project.id, { tasks: tasks[index]?.data, notes: notes[index]?.data });
  });

  return {
    projects,
    stats,
    isPending: projectsQuery.isPending,
    error: projectsQuery.error,
  };
}

/** Applies a change to every cached copy of a project (lists and detail) right away. */
function patchCachedProject(client: QueryClient, projectId: string, patch: Partial<Project>) {
  client.setQueriesData<Project[] | Project>({ queryKey: queryKeys.projects.all }, (data) => {
    if (Array.isArray(data)) return data.map((project) => (project.id === projectId ? { ...project, ...patch } : project));
    if (data && data.id === projectId) return { ...data, ...patch };
    return data;
  });
}

/**
 * Favorite and archive changes. They update the cache optimistically and then invalidate the
 * shared projects key, so the sidebar's Favorites follow at once.
 */
export function useProjectActions() {
  const client = useQueryClient();
  const invalidate = () => client.invalidateQueries({ queryKey: queryKeys.projects.all });

  const setFavorite = useMutation({
    mutationFn: ({ projectId, isFavorite }: { projectId: string; isFavorite: boolean }) =>
      projectsApi.update(projectId, { isFavorite }),
    onMutate: ({ projectId, isFavorite }) => patchCachedProject(client, projectId, { isFavorite }),
    onSettled: invalidate,
  });

  const setArchived = useMutation({
    mutationFn: ({ projectId, archived }: { projectId: string; archived: boolean }) =>
      projectsApi.update(projectId, { archived }),
    onMutate: ({ projectId, archived }) =>
      patchCachedProject(client, projectId, { archivedAt: archived ? new Date().toISOString() : null }),
    onSettled: invalidate,
  });

  const remove = useMutation({
    mutationFn: (projectId: string) => projectsApi.remove(projectId),
    onSuccess: async (_result, projectId) => {
      client.removeQueries({ queryKey: queryKeys.tasks.byProject(projectId) });
      client.removeQueries({ queryKey: queryKeys.notes.byProject(projectId) });
      await invalidate();
    },
  });

  return { setFavorite, setArchived, remove };
}

export interface NewProjectInput {
  name: string;
  description: string;
  emoji: string;
}

/** Creates the project and its first empty note, then opens that note. */
export function useCreateProject() {
  const client = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: async ({ name, description, emoji }: NewProjectInput) => {
      const project = await projectsApi.create({
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
        emoji,
      });
      await notesApi.create(project.id, {});
      return project;
    },
    onSuccess: async (project) => {
      await client.invalidateQueries({ queryKey: queryKeys.projects.all });
      router.push(routes.projectNote(project.id));
    },
    // The project may exist even when its note failed; refresh so it is not missing from the UI.
    onError: () => client.invalidateQueries({ queryKey: queryKeys.projects.all }),
  });
}
