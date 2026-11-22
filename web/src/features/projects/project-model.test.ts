import { describe, expect, it } from 'vitest';
import type { Project } from '@/lib/api/types';
import { cardDateLabel, gallerySubtitle, plural, relativeDay, splitSections, taskProgress } from './project-model';

const project = (id: string, isFavorite: boolean, archivedAt: string | null = null): Project => ({
  id,
  name: id,
  description: null,
  emoji: null,
  isFavorite,
  archivedAt,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
});

describe('splitSections', () => {
  it('splits favorites, other active projects, and archived ones, keeping API order', () => {
    const projects = [
      project('a', true),
      project('b', false),
      project('c', true, '2026-10-02T00:00:00.000Z'),
      project('d', true),
      project('e', false, '2026-10-03T00:00:00.000Z'),
    ];

    const sections = splitSections(projects);

    expect(sections.favorites.map((p) => p.id)).toEqual(['a', 'd']);
    expect(sections.others.map((p) => p.id)).toEqual(['b']);
    // An archived favorite is archived: it is hidden from the sidebar.
    expect(sections.archived.map((p) => p.id)).toEqual(['c', 'e']);
  });
});

describe('taskProgress', () => {
  it('counts completed tasks over all tasks', () => {
    const tasks = [{ status: 'COMPLETED' }, { status: 'IN_PROGRESS' }, { status: 'PENDING' }] as const;
    expect(taskProgress(tasks)).toEqual({ done: 1, total: 3, ratio: 1 / 3 });
  });

  it('is zero without tasks', () => {
    expect(taskProgress([])).toEqual({ done: 0, total: 0, ratio: 0 });
  });
});

describe('copy', () => {
  it('pluralizes counts', () => {
    expect(plural(1, 'note')).toBe('1 note');
    expect(plural(2, 'note')).toBe('2 notes');
    expect(plural(0, 'task')).toBe('0 tasks');
  });

  it('builds the toolbar subtitle from active and archived counts', () => {
    expect(gallerySubtitle([project('a', true), project('b', false), project('c', false, '2026-10-02T00:00:00.000Z')])).toBe(
      '2 projects · 1 archived',
    );
    expect(gallerySubtitle([project('a', true)])).toBe('1 project · 0 archived');
  });

  it('describes the edit time like the design', () => {
    const now = new Date(2026, 10, 22, 15, 0);
    const at = (date: Date) => date.toISOString();
    expect(relativeDay(at(new Date(2026, 10, 22, 14, 59, 40)), now)).toBe('just now');
    expect(relativeDay(at(new Date(2026, 10, 22, 14, 48)), now)).toBe('12 min ago');
    expect(relativeDay(at(new Date(2026, 10, 22, 14, 0)), now)).toBe('1 h ago');
    expect(relativeDay(at(new Date(2026, 10, 22, 8, 0)), now)).toBe('today');
    expect(relativeDay(at(new Date(2026, 10, 21, 23, 0)), now)).toBe('yesterday');
    expect(relativeDay(at(new Date(2026, 10, 17, 9, 0)), now)).toBe('Nov 17');
    expect(relativeDay(at(new Date(2025, 10, 17, 9, 0)), now)).toBe('Nov 17, 2025');
  });

  it('labels archived cards with their archive date instead of the edit time', () => {
    const now = new Date(2026, 10, 22, 15, 0);
    const archived = { updatedAt: now.toISOString(), archivedAt: new Date(2026, 9, 2, 12, 0).toISOString() };
    expect(cardDateLabel(archived, now)).toBe('Archived Oct 2');
    expect(cardDateLabel({ updatedAt: new Date(2026, 10, 21, 9, 0).toISOString(), archivedAt: null }, now)).toBe('Edited yesterday');
  });
});
