import { ApiError } from '@/lib/api/http';
import type { ValidationIssue } from '@/lib/api/types';

/** What every auth page says when the API cannot be reached. */
export const NETWORK_MESSAGE = 'Could not reach Mimir. Check your connection and try again.';

function isIssue(value: unknown): value is ValidationIssue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'message' in value &&
    typeof value.message === 'string'
  );
}

/** The first message per form field of a 400 VALIDATION_ERROR (its `details` are Zod issues). */
export function validationFieldErrors<F extends string>(
  error: unknown,
  fields: readonly F[],
): Partial<Record<F, string>> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR' || !Array.isArray(error.details)) return {};
  const known: readonly string[] = fields;
  const errors: Partial<Record<F, string>> = {};
  for (const issue of error.details) {
    if (isIssue(issue) && known.includes(issue.path)) errors[issue.path as F] ??= issue.message;
  }
  return errors;
}
