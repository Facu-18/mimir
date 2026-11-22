import type { z } from 'zod';
import { ValidationError } from './http-error.js';

/** Parses untrusted request input into a DTO, or throws a ValidationError (HTTP 400). */
export function parseDto<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError(result.error.issues);
  return result.data;
}
