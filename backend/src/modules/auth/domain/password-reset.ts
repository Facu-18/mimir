import type { EmailVerificationRepository } from './email-verification.js';

/**
 * Single-use password reset tokens. Only the SHA-256 of each token is stored. Same contract as
 * email verification tokens (`replaceForUser` keeps only the newest link, `claim` is one atomic
 * delete), plus a way to drop every reset link of a user once the password changed.
 */
export interface PasswordResetRepository extends EmailVerificationRepository {
  deleteForUser(userId: string): Promise<void>;
}
