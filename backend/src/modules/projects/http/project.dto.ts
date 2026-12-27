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
/** One emoji grapheme; the bound leaves room for ZWJ sequences and skin-tone modifiers. */
const emoji = z
  .string()
  .trim()
  .min(1, 'Emoji must not be blank')
  .max(16, 'Emoji must be at most 16 characters')
  .nullable();
const isFavorite = z.boolean();
/** true archives the project now, false unarchives it. */
const archived = z.boolean();

export const createProjectDto = z.object({
  name,
  description: description.optional().transform((value) => value ?? null),
  emoji: emoji.optional().transform((value) => value ?? null),
  isFavorite: isFavorite.optional().transform((value) => value ?? false),
  archived: archived.optional(),
});
export type CreateProjectDto = z.infer<typeof createProjectDto>;

export const updateProjectDto = z
  .object({
    name: name.optional(),
    description: description.optional(),
    emoji: emoji.optional(),
    isFavorite: isFavorite.optional(),
    archived: archived.optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });
export type UpdateProjectDto = z.infer<typeof updateProjectDto>;

/** `?archived=true|false`; absent lists every project. */
export const listProjectsQueryDto = z.object({
  archived: z
    .enum(['true', 'false'], { error: 'archived must be true or false' })
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
});

export const projectParamsDto = z.object({ id: z.uuid('Project id must be a UUID') });

export interface ProjectResponseDto {
  id: string;
  name: string;
  description: string | null;
  emoji: string | null;
  isFavorite: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toProjectResponse(project: Project): ProjectResponseDto {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    emoji: project.emoji,
    isFavorite: project.isFavorite,
    archivedAt: project.archivedAt ? project.archivedAt.toISOString() : null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}
