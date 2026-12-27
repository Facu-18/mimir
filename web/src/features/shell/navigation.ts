import type { IconName } from '@/shared/ui/icon/icons';

const projectPath = (projectId: string, view: 'note' | 'board' | 'tasks' | 'calendar') => `/projects/${encodeURIComponent(projectId)}/${view}`;

export const routes = {
  home: '/',
  projects: '/projects',
  projectNote: (projectId: string) => projectPath(projectId, 'note'),
  projectBoard: (projectId: string) => projectPath(projectId, 'board'),
  projectTasks: (projectId: string) => projectPath(projectId, 'tasks'),
  projectCalendar: (projectId: string) => projectPath(projectId, 'calendar'),
  /** The board of every active project ("All projects" in the project selector). */
  board: '/board',
  /** The task list of every active project. */
  tasks: '/tasks',
  /** The month calendar of every active project. */
  calendar: '/calendar',
  settings: '/settings',
} as const;

/** The sidebar row a path belongs to. */
export type NavSection = 'home' | 'projects' | 'board' | 'tasks' | 'calendar' | 'settings';

export interface NavEntry {
  section: NavSection;
  label: string;
  icon: IconName;
  /** Which sidebar count to show next to the label, if any. */
  count?: 'projects' | 'tasks';
}

/** Sidebar navigation, in the order of the v3 sidebar symbols (`91:1326`); Calendar is ours (S3). */
export const navEntries: readonly NavEntry[] = [
  { section: 'home', label: 'Home', icon: 'home22' },
  { section: 'projects', label: 'Projects', icon: 'folder22', count: 'projects' },
  { section: 'board', label: 'Board', icon: 'board22' },
  { section: 'tasks', label: 'Tasks', icon: 'tasks22', count: 'tasks' },
  { section: 'calendar', label: 'Calendar', icon: 'calendar20' },
];

/** Board, Tasks, and Calendar open the project you are in; without one they show all projects. */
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
    case 'calendar':
      return currentProjectId ? routes.projectCalendar(currentProjectId) : routes.calendar;
    case 'settings':
      return routes.settings;
  }
}

/** A project's board, list, and calendar belong to Board, Tasks, and Calendar; its note belongs to Projects. */
export function sectionOf(pathname: string): NavSection | undefined {
  if (pathname === routes.home) return 'home';
  const view = viewFromPath(pathname);
  if (view === 'board') return 'board';
  if (view === 'list') return 'tasks';
  if (view === 'calendar') return 'calendar';
  if (pathname === routes.settings || pathname.startsWith(`${routes.settings}/`)) return 'settings';
  if (pathname === routes.projects || pathname.startsWith(`${routes.projects}/`)) return 'projects';
  return undefined;
}

/** The project id in `/projects/:projectId/...`, if the path is inside a project. */
export function projectIdFromPath(pathname: string): string | undefined {
  const match = /^\/projects\/([^/]+)(?:\/|$)/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

export type ViewId = 'note' | 'board' | 'list' | 'calendar';

export interface ViewEntry {
  id: ViewId;
  label: string;
  icon: IconName;
}

/** The view switch of the top bar (`92:1467`), plus our Calendar segment. */
export const viewEntries: readonly ViewEntry[] = [
  { id: 'note', label: 'Note', icon: 'note18' },
  { id: 'board', label: 'Board', icon: 'board18' },
  { id: 'list', label: 'List', icon: 'list18' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar17' },
];

export function viewFromPath(pathname: string): ViewId | undefined {
  const scoped = /^\/projects\/[^/]+\/(note|board|tasks|calendar)(?:\/|$)/.exec(pathname)?.[1];
  if (scoped) return scoped === 'tasks' ? 'list' : (scoped as ViewId);
  if (pathname === routes.board || pathname.startsWith(`${routes.board}/`)) return 'board';
  if (pathname === routes.tasks || pathname.startsWith(`${routes.tasks}/`)) return 'list';
  if (pathname === routes.calendar || pathname.startsWith(`${routes.calendar}/`)) return 'calendar';
  return undefined;
}

/**
 * Where each view lives for a project. Board, List, and Calendar without a project show all projects;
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
    case 'calendar':
      return projectId ? routes.projectCalendar(projectId) : routes.calendar;
  }
}

/** Opens a picked project in the view the person is on (board, list, or calendar), otherwise its note. */
export function projectViewHref(projectId: string, pathname: string): string {
  const view = viewFromPath(pathname);
  return viewHref(view === 'board' || view === 'list' || view === 'calendar' ? view : 'note', projectId) ?? routes.projectNote(projectId);
}
