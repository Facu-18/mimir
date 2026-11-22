'use client';

import { useProjects } from '@/lib/api/hooks';
import { PagePlaceholder } from '@/features/shell/PagePlaceholder';

/** Placeholder for screen 01 (Note editor), replaced by T3. */
export function NotePagePlaceholder({ projectId }: { projectId: string }) {
  const { data } = useProjects();
  const project = data?.find((candidate) => candidate.id === projectId);

  return (
    <PagePlaceholder
      toolbar={{
        title: project?.name ?? 'Note',
        primaryAction: { label: 'Generate tasks', icon: 'aiButton', onClick: () => undefined, disabled: true },
      }}
      heading="The note editor is coming in T3"
    >
      This is where the free-form note of {project ? `“${project.name}”` : 'this project'} and the tasks extracted from it will live.
    </PagePlaceholder>
  );
}
