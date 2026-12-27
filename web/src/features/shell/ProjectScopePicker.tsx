'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useProjects } from '@/lib/api/hooks';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import { routes, type ViewId, viewHref } from './navigation';

const ALL_PROJECTS = '';

export interface ProjectScopePickerProps {
  /** The project in the URL; undefined is "All projects". */
  projectId: string | undefined;
  /** The view to stay on when another project is picked. */
  view: Exclude<ViewId, 'note'>;
}

/** The scope chip (`92:1497`) choosing the project Board, Tasks, and Calendar show, with "All projects" first. */
export function ProjectScopePicker({ projectId, view }: ProjectScopePickerProps) {
  const router = useRouter();
  const projectsQuery = useProjects();
  const options = useMemo<Option<string>[]>(
    () => [
      { value: ALL_PROJECTS, label: 'All projects' },
      ...(projectsQuery.data ?? [])
        .filter((project) => project.archivedAt === null)
        .map((project) => ({ value: project.id, label: project.emoji ? `${project.emoji} ${project.name}` : project.name })),
    ],
    [projectsQuery.data],
  );

  const choose = (value: string) => {
    router.push(viewHref(view, value === ALL_PROJECTS ? undefined : value) ?? routes.projects);
  };

  return (
    <PopupButton label="Project" value={projectId ?? ALL_PROJECTS} options={options} onChange={choose} align="start" variant="chip" icon="folder14" />
  );
}
