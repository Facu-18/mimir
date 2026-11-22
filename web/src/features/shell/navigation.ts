import type { IconName } from '@/shared/ui/icon/icons';

export const routes = {
  home: '/',
  projects: '/projects',
  projectNote: (projectId: string) => `/projects/${encodeURIComponent(projectId)}/note`,
  board: '/board',
  tasks: '/tasks',
  settings: '/settings',
} as const;

export interface NavEntry {
  href: string;
  label: string;
  icon: IconName;
  /** Which sidebar count to show next to the label, if any. */
  count?: 'projects' | 'tasks';
}

/** Sidebar navigation, in the order of the Figma Sidebar `12:59`. */
export const navEntries: readonly NavEntry[] = [
  { href: routes.home, label: 'Home', icon: 'home' },
  { href: routes.projects, label: 'Projects', icon: 'folder', count: 'projects' },
  { href: routes.board, label: 'Board', icon: 'board' },
  { href: routes.tasks, label: 'Tasks', icon: 'tasks', count: 'tasks' },
];

/** Home matches only itself; every other entry also owns its nested routes. */
export function isNavActive(href: string, pathname: string): boolean {
  if (href === routes.home) return pathname === routes.home;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The project id in `/projects/:projectId/...`, if the path is inside a project. */
export function projectIdFromPath(pathname: string): string | undefined {
  const match = /^\/projects\/([^/]+)(?:\/|$)/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

export type ViewId = 'note' | 'board' | 'list';

export interface ViewEntry {
  id: ViewId;
  label: string;
  icon: IconName;
}

/** The segmented view switch of the unified toolbar (`13:241`). */
export const viewEntries: readonly ViewEntry[] = [
  { id: 'note', label: 'Note', icon: 'note16' },
  { id: 'board', label: 'Board', icon: 'board16' },
  { id: 'list', label: 'List', icon: 'tasks16' },
];

export function viewFromPath(pathname: string): ViewId | undefined {
  if (/^\/projects\/[^/]+\/note(?:\/|$)/.test(pathname)) return 'note';
  if (isNavActive(routes.board, pathname)) return 'board';
  if (isNavActive(routes.tasks, pathname)) return 'list';
  return undefined;
}

/** Where each view lives. The note view needs a project; without one it has no route. */
export function viewHref(view: ViewId, projectId: string | undefined): string | undefined {
  switch (view) {
    case 'note':
      return projectId ? routes.projectNote(projectId) : undefined;
    case 'board':
      return routes.board;
    case 'list':
      return routes.tasks;
  }
}
