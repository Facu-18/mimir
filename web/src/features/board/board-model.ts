import type { Project, Task, TaskStatus } from '@/lib/api/types';
import type { IconName } from '@/shared/ui/icon/icons';

/** The board columns (screen 03 `52:479`), in order, with the status each one holds. */
export const BOARD_COLUMNS = [
  { status: 'PENDING', title: 'To do', dot: 'statusDotTodo' },
  { status: 'IN_PROGRESS', title: 'In progress', dot: 'statusDotProgress' },
  { status: 'COMPLETED', title: 'Done', dot: 'statusDotDone' },
] as const satisfies readonly { status: TaskStatus; title: string; dot: IconName }[];

export type BoardColumnDef = (typeof BOARD_COLUMNS)[number];

export type TasksByStatus = Record<TaskStatus, Task[]>;

/** Splits tasks into the three columns, keeping their API order inside each column. */
export function groupByStatus(tasks: readonly Task[]): TasksByStatus {
  const groups: TasksByStatus = { PENDING: [], IN_PROGRESS: [], COMPLETED: [] };
  for (const task of tasks) groups[task.status].push(task);
  return groups;
}

/** Returns a copy of the list with one task's status changed; the same list when nothing changes. */
export function setTaskStatus(tasks: readonly Task[], taskId: string, status: TaskStatus): Task[] {
  let changed = false;
  const next = tasks.map((task) => {
    if (task.id !== taskId || task.status === status) return task;
    changed = true;
    return { ...task, status };
  });
  return changed ? next : (tasks as Task[]);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return BOARD_COLUMNS.some((column) => column.status === value);
}

/**
 * The status a drop should give the task: the column it was dropped on, or null when it was
 * dropped outside every column or back on its own column (no PATCH then).
 */
export function resolveDrop(task: Pick<Task, 'status'>, overId: unknown): TaskStatus | null {
  if (!isTaskStatus(overId) || overId === task.status) return null;
  return overId;
}

/** The letter in the project chip's badge (BoardCard `52:478`): the name's first character. */
export function projectInitial(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase() : '?';
}

/** The toolbar subtitle: "All projects · 8 tasks". */
export function boardSubtitle(taskCount: number | undefined, scoped = false): string | undefined {
  const count = taskCount === undefined ? undefined : `${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}`;
  if (scoped) return count;
  return count === undefined ? 'All projects' : `All projects · ${count}`;
}

export function projectsById(projects: readonly Project[]): Map<string, Project> {
  return new Map(projects.map((project) => [project.id, project]));
}
