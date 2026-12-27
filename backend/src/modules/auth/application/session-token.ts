import { createHash, randomBytes } from 'node:crypto';

/** A random 32-byte token, base64url-encoded. Only the client keeps it; the server stores its hash. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hex of a session token, which is what the sessions table stores and looks up. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
