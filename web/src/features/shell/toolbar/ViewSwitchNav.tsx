'use client';

import { usePathname, useRouter } from 'next/navigation';
import { projectIdFromPath, type ViewId, viewEntries, viewFromPath, viewHref } from '../navigation';
import { ViewSwitch } from './ViewSwitch';

export interface ViewSwitchNavProps {
  /** The project the Note view opens; without one the Note segment is disabled. */
  projectId: string | undefined;
}

/**
 * Connects the Note / Board / List / Calendar switch to the router. Board, List, and Calendar keep the project in
 * the URL, so a project's note switches to that project's board; from the all-projects board
 * the list also shows all projects.
 */
export function ViewSwitchNav({ projectId }: ViewSwitchNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const scopeProjectId = projectIdFromPath(pathname);
  const hrefOf = (view: ViewId) => viewHref(view, view === 'note' ? projectId : scopeProjectId);
  const options = viewEntries.map((entry) => ({ ...entry, disabled: hrefOf(entry.id) === undefined }));

  const navigate = (view: ViewId) => {
    const href = hrefOf(view);
    if (href) router.push(href);
  };

  return <ViewSwitch label="View" options={options} value={viewFromPath(pathname)} onChange={navigate} />;
}
