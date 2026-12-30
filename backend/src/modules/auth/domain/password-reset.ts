import type { EmailVerificationRepository } from './email-verification.js';

/**
 * Single-use password reset tokens. Only the SHA-256 of each token is stored. Same contract as
 * email verification tokens (`replaceForUser` keeps only the newest link, `claim` is one atomic
 * delete, `deleteForUser` drops every link of a user once the password changed).
 */
export type PasswordResetRepository = EmailVerificationRepository;
