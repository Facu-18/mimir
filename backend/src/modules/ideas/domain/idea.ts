import { DomainError } from '../../../shared/domain/errors.js';
import type { NewTask, Task } from '../../tasks/domain/task.js';

export const IDEA_STATUSES = ['KEPT', 'CONVERTED', 'DISMISSED'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

/** A thought with no commitment the AI kept from a note, apart from its tasks. */
export interface Idea {
  id: string;
  noteId: string;
  text: string;
  /** Verbatim note text the idea comes from. */
  sourceExcerpt: string;
  status: IdeaStatus;
  /** The task the idea became; set only when CONVERTED. */
  taskId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ConvertResult =
  | { status: 'converted'; idea: Idea; task: Task }
  | { status: 'not_found' }
  | { status: 'already_resolved' };

export type DismissResult = { status: 'dismissed'; idea: Idea } | { status: 'not_found' } | { status: 'already_resolved' };

/** Port implemented by infrastructure. Every lookup is scoped to the note's owner. */
export interface IdeaRepository {
  noteExists(userId: string, noteId: string): Promise<boolean>;
  listByNote(userId: string, noteId: string, status: IdeaStatus): Promise<Idea[]>;
  /**
   * Atomically claims a KEPT idea and turns it into a manual task in the note's project,
   * linked to the note with the idea's excerpt. The idea becomes CONVERTED with that task.
   */
  convert(userId: string, id: string): Promise<ConvertResult>;
  /** Atomically claims a KEPT idea and marks it DISMISSED. */
  dismiss(userId: string, id: string): Promise<DismissResult>;
}

/** The task an idea becomes: its text as the title, with no invented date, time, or priority. */
export function taskFromIdea(idea: Pick<Idea, 'text'>, projectId: string): NewTask {
  return {
    projectId,
    title: idea.text.trim().slice(0, TITLE_MAX),
    description: null,
    dueDate: null,
    dueTime: null,
    status: 'PENDING',
    priority: null,
    source: 'MANUAL',
  };
}

/** Same limit as a task title, so a converted idea is always a valid task. */
const TITLE_MAX = 200;

/** The idea was already converted or dismissed. */
export class IdeaResolvedError extends DomainError {
  readonly code = 'IDEA_RESOLVED';

  constructor(id: string) {
    super(`Idea ${id} was already converted or dismissed`);
  }
}
