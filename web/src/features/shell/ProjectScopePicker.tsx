'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useProjects } from '@/lib/api/hooks';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import { routes, viewHref } from './navigation';

const ALL_PROJECTS = '';

export interface ProjectScopePickerProps {
  /** The project in the URL; undefined is "All projects". */
  projectId: string | undefined;
  /** The view to stay on when another project is picked. */
  view: 'board' | 'list';
}

/** The toolbar selector of the project Board and Tasks show, with "All projects" first. */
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
    if (value === ALL_PROJECTS) router.push(view === 'board' ? routes.board : routes.tasks);
    else router.push(viewHref(view, value) ?? routes.projectNote(value));
  };

  return <PopupButton label="Project" value={projectId ?? ALL_PROJECTS} options={options} onChange={choose} align="start" />;
}
