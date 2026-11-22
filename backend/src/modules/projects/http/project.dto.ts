import { z } from 'zod';
import type { Project } from '../domain/project.js';

const name = z.string().trim().min(1, 'Name is required').max(120);
/** Blank descriptions are stored as null, so "no description" has one representation. */
const description = z
  .string()
  .trim()
  .max(2000)
  .nullable()
  .transform((value) => (value ? value : null));

export const createProjectDto = z.object({
  name,
  description: description.optional().transform((value) => value ?? null),
});
export type CreateProjectDto = z.infer<typeof createProjectDto>;

export const updateProjectDto = z
  .object({ name: name.optional(), description: description.optional() })
  .refine((dto) => dto.name !== undefined || dto.description !== undefined, {
    message: 'Provide at least one field to update',
  });
export type UpdateProjectDto = z.infer<typeof updateProjectDto>;

export const projectParamsDto = z.object({ id: z.uuid('Project id must be a UUID') });

export interface ProjectResponseDto {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toProjectResponse(project: Project): ProjectResponseDto {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}
