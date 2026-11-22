import type { ListProjectsFilter, ListTasksFilter, SuggestionStatus } from './types';

/** One place for React Query keys, so mutations can invalidate exactly what they change. */
export const queryKeys = {
  projects: {
    all: ['projects'] as const,
    list: (filter: ListProjectsFilter = {}) => ['projects', 'list', filter] as const,
    detail: (projectId: string) => ['projects', 'detail', projectId] as const,
  },
  notes: {
    all: ['notes'] as const,
    byProject: (projectId: string) => ['notes', 'project', projectId] as const,
    detail: (noteId: string) => ['notes', 'detail', noteId] as const,
  },
  tasks: {
    all: ['tasks'] as const,
    byProject: (projectId: string, filter: ListTasksFilter = {}) => ['tasks', 'project', projectId, filter] as const,
    /** Under `tasks.all`, so every invalidation of all tasks also refreshes each note's list. */
    byNote: (noteId: string) => ['tasks', 'note', noteId] as const,
    detail: (taskId: string) => ['tasks', 'detail', taskId] as const,
  },
  ai: {
    info: ['ai', 'info'] as const,
  },
  suggestions: {
    all: ['suggestions'] as const,
    byNote: (noteId: string, status: SuggestionStatus = 'PENDING') => ['suggestions', 'note', noteId, status] as const,
  },
};
