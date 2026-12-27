import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES, type Task } from '../domain/task.js';

const title = z.string().trim().min(1, 'Title is required').max(200);
/** Blank descriptions are stored as null, so "no description" has one representation. */
const description = z
  .string()
  .trim()
  .max(5000)
  .nullable()
  .transform((value) => (value ? value : null));
const dueDate = z.iso.date('dueDate must be a calendar date (YYYY-MM-DD)').nullable();
const dueTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'dueTime must be a 24-hour time (HH:mm)')
  .nullable();
const status = z.enum(TASK_STATUSES);
const priority = z.enum(TASK_PRIORITIES).nullable();

export const createTaskDto = z.object({
  title,
  description: description.optional().transform((v) => v ?? null),
  dueDate: dueDate.optional().transform((v) => v ?? null),
  dueTime: dueTime.optional().transform((v) => v ?? null),
  status: status.optional().transform((v) => v ?? 'PENDING'),
  priority: priority.optional().transform((v) => v ?? null),
});

export const updateTaskDto = z
  .object({
    title: title.optional(),
    description: description.optional(),
    dueDate: dueDate.optional(),
    dueTime: dueTime.optional(),
    status: status.optional(),
    priority: priority.optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });
export type UpdateTaskDto = z.infer<typeof updateTaskDto>;

export const listTasksQueryDto = z.object({ status: status.optional() });
export const projectTasksParamsDto = z.object({ projectId: z.uuid('Project id must be a UUID') });
export const noteTasksParamsDto = z.object({ id: z.uuid('Note id must be a UUID') });
export const taskParamsDto = z.object({ id: z.uuid('Task id must be a UUID') });

export interface TaskResponseDto {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  dueTime: string | null;
  status: Task['status'];
  priority: Task['priority'];
  source: Task['source'];
  manuallyEditedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Note links in link creation order; empty for a manual task. */
  links: TaskLinkResponseDto[];
}

export interface TaskLinkResponseDto {
  noteId: string;
  sourceExcerpt: string;
}

export function toTaskResponse(task: Task): TaskResponseDto {
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    status: task.status,
    priority: task.priority,
    source: task.source,
    manuallyEditedAt: task.manuallyEditedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    links: task.links.map((link) => ({ noteId: link.noteId, sourceExcerpt: link.sourceExcerpt })),
  };
}
