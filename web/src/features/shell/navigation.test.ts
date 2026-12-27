import { describe, expect, it } from 'vitest';
import { navEntries, navHref, projectViewHref, routes, sectionOf, viewFromPath, viewHref } from './navigation';

describe('project-scoped routes', () => {
  it('builds the board and tasks routes of a project', () => {
    expect(routes.projectBoard('p 1')).toBe('/projects/p%201/board');
    expect(routes.projectTasks('p1')).toBe('/projects/p1/tasks');
    expect(routes.projectCalendar('p 1')).toBe('/projects/p%201/calendar');
    expect(routes.calendar).toBe('/calendar');
  });

  it('reads the view from project-scoped and all-projects paths', () => {
    expect(viewFromPath('/projects/p1/note')).toBe('note');
    expect(viewFromPath('/projects/p1/board')).toBe('board');
    expect(viewFromPath('/projects/p1/tasks')).toBe('list');
    expect(viewFromPath('/board')).toBe('board');
    expect(viewFromPath('/tasks')).toBe('list');
    expect(viewFromPath('/projects/p1/calendar')).toBe('calendar');
    expect(viewFromPath('/calendar')).toBe('calendar');
    expect(viewFromPath('/projects')).toBeUndefined();
  });

  it('keeps the project when switching views, and stays on all projects without one', () => {
    expect(viewHref('board', 'p1')).toBe('/projects/p1/board');
    expect(viewHref('list', 'p1')).toBe('/projects/p1/tasks');
    expect(viewHref('board', undefined)).toBe('/board');
    expect(viewHref('list', undefined)).toBe('/tasks');
    expect(viewHref('note', undefined)).toBeUndefined();
    expect(viewHref('calendar', 'p1')).toBe('/projects/p1/calendar');
    expect(viewHref('calendar', undefined)).toBe('/calendar');
  });

  it('opens a picked project in the view the person is on, else its note', () => {
    expect(projectViewHref('p2', '/projects/p1/board')).toBe('/projects/p2/board');
    expect(projectViewHref('p2', '/board')).toBe('/projects/p2/board');
    expect(projectViewHref('p2', '/tasks')).toBe('/projects/p2/tasks');
    expect(projectViewHref('p2', '/calendar')).toBe('/projects/p2/calendar');
    expect(projectViewHref('p2', '/projects/p1/calendar')).toBe('/projects/p2/calendar');
    expect(projectViewHref('p2', '/projects/p1/note')).toBe('/projects/p2/note');
    expect(projectViewHref('p2', '/settings')).toBe('/projects/p2/note');
  });
});

describe('sidebar sections', () => {
  it('maps each path to the sidebar row that stays highlighted', () => {
    expect(sectionOf('/')).toBe('home');
    expect(sectionOf('/projects')).toBe('projects');
    expect(sectionOf('/projects/p1/note')).toBe('projects');
    expect(sectionOf('/board')).toBe('board');
    expect(sectionOf('/projects/p1/board')).toBe('board');
    expect(sectionOf('/tasks')).toBe('tasks');
    expect(sectionOf('/projects/p1/tasks')).toBe('tasks');
    expect(sectionOf('/settings')).toBe('settings');
    expect(sectionOf('/calendar')).toBe('calendar');
    expect(sectionOf('/projects/p1/calendar')).toBe('calendar');
  });

  it("points Board and Tasks at the current project, or at all projects without one", () => {
    const board = navEntries.find((entry) => entry.section === 'board');
    const tasks = navEntries.find((entry) => entry.section === 'tasks');
    const projects = navEntries.find((entry) => entry.section === 'projects');
    if (!board || !tasks || !projects) throw new Error('missing nav entry');
    expect(navHref(board, 'p1')).toBe('/projects/p1/board');
    expect(navHref(tasks, 'p1')).toBe('/projects/p1/tasks');
    expect(navHref(board, undefined)).toBe('/board');
    expect(navHref(projects, 'p1')).toBe('/projects');
  });

  it('lists Calendar after Tasks and points it at the current project, or at all projects', () => {
    expect(navEntries.map((entry) => entry.label)).toEqual(['Home', 'Projects', 'Board', 'Tasks', 'Calendar']);
    const calendar = navEntries.find((entry) => entry.section === 'calendar');
    if (!calendar) throw new Error('missing nav entry');
    expect(navHref(calendar, 'p1')).toBe('/projects/p1/calendar');
    expect(navHref(calendar, undefined)).toBe('/calendar');
  });
});
