'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ViewId, viewEntries, viewFromPath, viewHref } from '../navigation';
import { ViewSwitch } from './ViewSwitch';

export interface ViewSwitchNavProps {
  /** The project the Note view opens; without one the Note segment is disabled. */
  projectId: string | undefined;
}

/** Connects the Note / Board / List switch to the router. */
export function ViewSwitchNav({ projectId }: ViewSwitchNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const options = viewEntries.map((entry) => ({ ...entry, disabled: viewHref(entry.id, projectId) === undefined }));

  const navigate = (view: ViewId) => {
    const href = viewHref(view, projectId);
    if (href) router.push(href);
  };

  return <ViewSwitch label="View" options={options} value={viewFromPath(pathname)} onChange={navigate} />;
}
