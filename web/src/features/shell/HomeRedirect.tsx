'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useProjects } from '@/lib/api/hooks';
import { routes } from './navigation';
import { PagePlaceholder } from './PagePlaceholder';

/** `/` opens the first project's note; it explains itself while loading, empty, or offline. */
export function HomeRedirect() {
  const router = useRouter();
  const { data, isError, isPending } = useProjects();
  const first = data?.find((project) => project.archivedAt === null);

  useEffect(() => {
    if (first) router.replace(routes.projectNote(first.id));
  }, [first, router]);

  if (isError) {
    return (
      <PagePlaceholder toolbar={{ title: 'Home', center: null }} heading="Mimir can’t reach its API">
        Start the backend with <code>pnpm --dir backend dev</code>, then reload.
      </PagePlaceholder>
    );
  }
  if (isPending || first) return <PagePlaceholder toolbar={{ title: 'Home', center: null }} heading="Opening your notes…" />;

  return (
    <PagePlaceholder toolbar={{ title: 'Home', center: null }} heading="No projects yet">
      Create one from <Link href={routes.projects}>Projects</Link> to start writing.
    </PagePlaceholder>
  );
}
