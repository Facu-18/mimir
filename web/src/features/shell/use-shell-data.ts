'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useProjects, useTasksOfProjects } from '@/lib/api/hooks';
import type { Project } from '@/lib/api/types';
import { projectIdFromPath } from './navigation';

export interface ShellData {
  pathname: string;
  /** Projects that are not archived, in API order. */
  activeProjects: Project[];
  /** Favorites shown in the sidebar: `isFavorite && archivedAt === null`. */
  favorites: Project[];
  /** Undefined until known. */
  projectsCount: number | undefined;
  /** Open (not completed) tasks across active projects; undefined until known. */
  openTasksCount: number | undefined;
  /** The project in the URL, if any. */
  routeProjectId: string | undefined;
  /** The project the Note view opens: the one in the URL, else the last visited, else the first. */
  currentProjectId: string | undefined;
}

export function useShellData(): ShellData {
  const pathname = usePathname();
  const projectsQuery = useProjects();
  const activeProjects = useMemo(
    () => (projectsQuery.data ?? []).filter((project) => project.archivedAt === null),
    [projectsQuery.data],
  );
  const favorites = useMemo(() => activeProjects.filter((project) => project.isFavorite), [activeProjects]);
  const { tasks, isPending: tasksPending } = useTasksOfProjects(activeProjects);

  const routeProjectId = projectIdFromPath(pathname);
  const [lastProjectId, setLastProjectId] = useState<string>();
  useEffect(() => {
    if (routeProjectId) setLastProjectId(routeProjectId);
  }, [routeProjectId]);

  const known = (id: string | undefined) => (id && activeProjects.some((project) => project.id === id) ? id : undefined);
  const currentProjectId = known(routeProjectId) ?? known(lastProjectId) ?? activeProjects[0]?.id;

  const projectsLoaded = projectsQuery.isSuccess;
  return {
    pathname,
    activeProjects,
    favorites,
    projectsCount: projectsLoaded ? activeProjects.length : undefined,
    openTasksCount:
      projectsLoaded && !tasksPending ? tasks.filter((task) => task.status !== 'COMPLETED').length : undefined,
    routeProjectId,
    currentProjectId,
  };
}
