export const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type TaskSource = 'MANUAL' | 'AI';

/** Where a task came from: the note and the verbatim text the AI read it from. */
export interface TaskLink {
  noteId: string;
  sourceExcerpt: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  /** Calendar date "YYYY-MM-DD" with no time zone; null when unknown (never invented). */
  dueDate: string | null;
  /** Wall-clock "HH:mm" in the owner's time zone; null when unknown. */
  dueTime: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  source: TaskSource;
  /** When the user last edited the task's content by hand; the AI only suggests changes after that. */
  manuallyEditedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Note links in link creation order; empty for a task no note produced. */
  links: TaskLink[];
}

/** Fields whose manual change protects the task from automatic AI updates. Status is not one of them. */
export const CONTENT_FIELDS = ['title', 'description', 'dueDate', 'dueTime', 'priority'] as const;

export interface NewTask {
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  dueTime: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  source: TaskSource;
}

export interface TaskChanges {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority | null;
  manuallyEditedAt?: Date;
}

export interface TaskFilter {
  status?: TaskStatus;
}

/** Port implemented by infrastructure. Every lookup is scoped to the project's owner. */
export interface TaskRepository {
  projectExists(userId: string, projectId: string): Promise<boolean>;
  noteExists(userId: string, noteId: string): Promise<boolean>;
  create(task: NewTask): Promise<Task>;
  listByProject(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]>;
  /** Tasks linked to the note, in task creation order. */
  listByNote(userId: string, noteId: string): Promise<Task[]>;
  findById(userId: string, id: string): Promise<Task | null>;
  update(userId: string, id: string, changes: TaskChanges): Promise<Task | null>;
  delete(userId: string, id: string): Promise<boolean>;
}
