import { z } from 'zod';

/**
 * Shape every provider must return. All fields are required but nullable, which keeps
 * the schema valid for structured outputs and makes "unknown" explicit: null means
 * absent, and the model is told never to invent a value (README §12.3).
 */
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']).nullable();

const createOperation = z.object({
  type: z.literal('create'),
  title: z.string(),
  description: z.string().nullable(),
  dueDate: z.string().nullable().describe('YYYY-MM-DD, resolved from the reference date; null if not stated'),
  dueTime: z.string().nullable().describe('24-hour HH:mm; null if not stated'),
  priority,
  sourceExcerpt: z.string().describe('The exact note text this task comes from, including relative dates'),
});

const updateOperation = z.object({
  type: z.literal('update'),
  taskId: z.string(),
  title: z.string().nullable().describe('null means keep the current value'),
  description: z.string().nullable().describe('null means keep the current value'),
  dueDate: z.string().nullable().describe('null means keep the current value'),
  dueTime: z.string().nullable().describe('null means keep the current value'),
  priority: priority.describe('null means keep the current value'),
  sourceExcerpt: z.string(),
});

const unlinkOperation = z.object({
  type: z.literal('unlink'),
  taskId: z.string(),
  reason: z.string(),
});

const reviewOperation = z.object({
  type: z.literal('review'),
  taskId: z.string().nullable(),
  reason: z.string(),
});

const ideaOperation = z.object({
  type: z.literal('idea'),
  text: z.string().describe('The idea, short, in the note language'),
  sourceExcerpt: z.string().describe('The exact note text this idea comes from'),
});

export const aiOperationsSchema = z.object({
  operations: z.array(
    z.discriminatedUnion('type', [createOperation, updateOperation, unlinkOperation, reviewOperation, ideaOperation]),
  ),
  // Optional, unlike the operation fields: only a contextual instruction uses it, and a full
  // analysis (or an older fake reply) may leave it out.
  selectionRewrite: z
    .string()
    .nullable()
    .optional()
    .describe('Instruction only: the whole selected fragment with the correction applied; null when the text stays'),
});

export type AiOperations = z.infer<typeof aiOperationsSchema>;
export type AiOperation = AiOperations['operations'][number];
export type CreateOperation = z.infer<typeof createOperation>;
export type UpdateOperation = z.infer<typeof updateOperation>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Keeps a model-provided date only when it is a real calendar date; otherwise it stays empty. */
export function sanitizeDate(value: string | null): string | null {
  if (value === null || !DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value) ? value : null;
}

export function sanitizeTime(value: string | null): string | null {
  return value !== null && TIME.test(value) ? value : null;
}

/** Trims text and turns blank strings into null, so "nothing" has one representation. */
export function sanitizeText(value: string | null, maxLength: number): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}
