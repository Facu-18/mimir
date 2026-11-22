import type { Project, Task } from '@/lib/api/types';

/** The gallery's sections (screen 05 `58:1025`), each in API order. */
export interface ProjectSections {
  /** Active favorites: the projects pinned to the sidebar. */
  favorites: Project[];
  /** Active projects that are not favorites. */
  others: Project[];
  /** Archived projects, favorite or not; they never show in the sidebar. */
  archived: Project[];
}

export function splitSections(projects: readonly Project[]): ProjectSections {
  const sections: ProjectSections = { favorites: [], others: [], archived: [] };
  for (const project of projects) {
    if (project.archivedAt !== null) sections.archived.push(project);
    else if (project.isFavorite) sections.favorites.push(project);
    else sections.others.push(project);
  }
  return sections;
}

export interface TaskProgress {
  done: number;
  total: number;
  /** 0 to 1; 0 when the project has no tasks. */
  ratio: number;
}

/** "X of Y done": completed tasks over every task of the project. */
export function taskProgress(tasks: readonly Pick<Task, 'status'>[]): TaskProgress {
  const total = tasks.length;
  const done = tasks.filter((task) => task.status === 'COMPLETED').length;
  return { done, total, ratio: total === 0 ? 0 : done / total };
}

/** "1 note", "2 notes". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** The toolbar subtitle, "4 projects · 1 archived". */
export function gallerySubtitle(projects: readonly Project[]): string {
  const archived = projects.filter((project) => project.archivedAt !== null).length;
  return `${plural(projects.length - archived, 'project')} · ${archived} archived`;
}

const HOUR = 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Nov 17", with the year when it is not the current one. */
function shortDate(date: Date, now: Date): string {
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString('en-US', options);
}

/**
 * How long ago, in the design's words (`58:1003`): "just now", "12 min ago", "1 h ago" during the
 * last three hours, then "today", "yesterday", and "Nov 17".
 */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const elapsed = now.getTime() - date.getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / (24 * HOUR));

  if (days === 0) {
    if (elapsed < 60 * 1000) return 'just now';
    if (elapsed < HOUR) return `${Math.floor(elapsed / (60 * 1000))} min ago`;
    if (elapsed < 3 * HOUR) return `${Math.floor(elapsed / HOUR)} h ago`;
    return 'today';
  }
  if (days === 1) return 'yesterday';
  return shortDate(date, now);
}

/** The card's date line: "Edited …" from `updatedAt`, or "Archived Oct 2" for archived projects. */
export function cardDateLabel(project: Pick<Project, 'updatedAt' | 'archivedAt'>, now: Date = new Date()): string {
  if (project.archivedAt !== null) return `Archived ${shortDate(new Date(project.archivedAt), now)}`;
  return `Edited ${relativeDay(project.updatedAt, now)}`;
}
