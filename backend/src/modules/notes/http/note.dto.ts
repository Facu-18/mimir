import { z } from 'zod';
import type { Note } from '../domain/note.js';

/** Upper bound on note size, to cap storage and future AI context (README §6.4). */
export const MAX_NOTE_LENGTH = 100_000;

const content = z.string().max(MAX_NOTE_LENGTH, `Content must be at most ${MAX_NOTE_LENGTH} characters`);

/** Blank titles are stored as null, so "untitled" has one representation. */
const title = z
  .string()
  .trim()
  .max(200, 'Title must be at most 200 characters')
  .nullable()
  .transform((value) => (value ? value : null));

export const createNoteDto = z.object({
  content: content.optional().transform((value) => value ?? ''),
  title: title.optional().transform((value) => value ?? null),
});

/** `title` is required; send null to clear it. */
export const renameNoteDto = z.object({ title });

export const saveNoteContentDto = z.object({
  content,
  baseRevision: z.number().int().min(0, 'baseRevision must be 0 or greater'),
});

export const resetNoteDto = z.object({
  baseRevision: z.number().int().min(0, 'baseRevision must be 0 or greater'),
});

export const projectNotesParamsDto = z.object({ projectId: z.uuid('Project id must be a UUID') });
export const noteParamsDto = z.object({ id: z.uuid('Note id must be a UUID') });

export interface NoteResponseDto {
  id: string;
  projectId: string;
  title: string | null;
  content: string;
  revision: number;
  lastAnalyzedRevision: number | null;
  createdAt: string;
  updatedAt: string;
}

export function toNoteResponse(note: Note): NoteResponseDto {
  return {
    id: note.id,
    projectId: note.projectId,
    title: note.title,
    content: note.content,
    revision: note.revision,
    lastAnalyzedRevision: note.lastAnalyzedRevision,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}
