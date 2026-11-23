import type { IconName } from '@/shared/ui/icon/icons';

const projectPath = (projectId: string, view: 'note' | 'board' | 'tasks') => `/projects/${encodeURIComponent(projectId)}/${view}`;

export const routes = {
  home: '/',
  projects: '/projects',
  projectNote: (projectId: string) => projectPath(projectId, 'note'),
  projectBoard: (projectId: string) => projectPath(projectId, 'board'),
  projectTasks: (projectId: string) => projectPath(projectId, 'tasks'),
  /** The board of every active project ("All projects" in the project selector). */
  board: '/board',
  /** The task list of every active project. */
  tasks: '/tasks',
  settings: '/settings',
} as const;

/** The sidebar row a path belongs to. */
export type NavSection = 'home' | 'projects' | 'board' | 'tasks' | 'settings';

export interface NavEntry {
  section: NavSection;
  label: string;
  icon: IconName;
  /** Which sidebar count to show next to the label, if any. */
  count?: 'projects' | 'tasks';
}

/** Sidebar navigation, in the order of the Figma Sidebar `12:59`. */
export const navEntries: readonly NavEntry[] = [
  { section: 'home', label: 'Home', icon: 'home' },
  { section: 'projects', label: 'Projects', icon: 'folder', count: 'projects' },
  { section: 'board', label: 'Board', icon: 'board' },
  { section: 'tasks', label: 'Tasks', icon: 'tasks', count: 'tasks' },
];

/** Board and Tasks open the project you are in; without one they show all projects. */
export function navHref(entry: NavEntry, currentProjectId: string | undefined): string {
  switch (entry.section) {
    case 'home':
      return routes.home;
    case 'projects':
      return routes.projects;
    case 'board':
      return currentProjectId ? routes.projectBoard(currentProjectId) : routes.board;
    case 'tasks':
      return currentProjectId ? routes.projectTasks(currentProjectId) : routes.tasks;
    case 'settings':
      return routes.settings;
  }
}

/** A project's board and list belong to Board and Tasks; its note belongs to Projects. */
export function sectionOf(pathname: string): NavSection | undefined {
  if (pathname === routes.home) return 'home';
  const view = viewFromPath(pathname);
  if (view === 'board') return 'board';
  if (view === 'list') return 'tasks';
  if (pathname === routes.settings || pathname.startsWith(`${routes.settings}/`)) return 'settings';
  if (pathname === routes.projects || pathname.startsWith(`${routes.projects}/`)) return 'projects';
  return undefined;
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
  const scoped = /^\/projects\/[^/]+\/(note|board|tasks)(?:\/|$)/.exec(pathname)?.[1];
  if (scoped) return scoped === 'tasks' ? 'list' : (scoped as ViewId);
  if (pathname === routes.board || pathname.startsWith(`${routes.board}/`)) return 'board';
  if (pathname === routes.tasks || pathname.startsWith(`${routes.tasks}/`)) return 'list';
  return undefined;
}

/**
 * Where each view lives for a project. Board and List without a project show all projects;
 * the note view needs a project, so without one it has no route.
 */
export function viewHref(view: ViewId, projectId: string | undefined): string | undefined {
  switch (view) {
    case 'note':
      return projectId ? routes.projectNote(projectId) : undefined;
    case 'board':
      return projectId ? routes.projectBoard(projectId) : routes.board;
    case 'list':
      return projectId ? routes.projectTasks(projectId) : routes.tasks;
  }
}

/** Opens a picked project in the view the person is on (board or list), otherwise its note. */
export function projectViewHref(projectId: string, pathname: string): string {
  const view = viewFromPath(pathname);
  return viewHref(view === 'board' || view === 'list' ? view : 'note', projectId) ?? routes.projectNote(projectId);
}
