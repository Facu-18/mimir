import { createHash } from 'node:crypto';

/** Fingerprint used to skip saves and AI runs when the text did not change (README §6.1). */
export function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}
