import { z } from 'zod';
import { type User, normalizeEmail } from '../../users/domain/user.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../domain/password-hasher.js';

const email = z.string().max(320).transform(normalizeEmail);

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const timezone = z.string().trim().refine(isTimeZone, 'Time zone is not a valid IANA zone');

/** Login does not check the email format: any wrong value is just invalid credentials. */
export const loginDto = z.object({
  email: email.pipe(z.string().min(1, 'Email is required')),
  password: z.string().min(1, 'Password is required').max(MAX_PASSWORD_LENGTH),
});

/** The password rule for every new password: sign-up and reset. */
const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH);

export const signupDto = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: email.pipe(z.email('Email is invalid')),
  password: newPassword,
  timezone: timezone.optional(),
});

/** A Google OAuth access token from the Google Identity Services token client, plus the browser's zone for a new account. */
export const googleSignInDto = z.object({
  accessToken: z.string().min(1, 'Access token is required').max(4096),
  timezone: timezone.optional(),
});

/** Resending never checks the email format either: every request answers the same 202. */
export const resendVerificationDto = z.object({
  email: email.pipe(z.string().min(1, 'Email is required')),
});

const linkToken = z.string().min(1, 'Token is required').max(200);

export const verifyEmailDto = z.object({
  token: linkToken,
});

/** Like resending, a reset request never checks the email format: every request answers the same 202. */
export const forgotPasswordDto = z.object({
  email: email.pipe(z.string().min(1, 'Email is required')),
});

export const resetPasswordDto = z.object({
  token: linkToken,
  password: newPassword,
});

export function toUserResponse(user: User) {
  return {
    user: { id: user.id, name: user.name, email: user.email, timezone: user.timezone, emailVerified: user.emailVerified },
  };
}
