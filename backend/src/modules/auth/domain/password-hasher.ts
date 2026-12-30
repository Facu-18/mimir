/** Hashes and verifies passwords. The stored hash carries everything needed to verify it later. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** False for a wrong password and for a malformed or unknown hash format; never throws for either. */
  verify(password: string, storedHash: string): Promise<boolean>;
}

export const MIN_PASSWORD_LENGTH = 10;
/** Bounds the work one request can ask the hasher to do. */
export const MAX_PASSWORD_LENGTH = 1024;
