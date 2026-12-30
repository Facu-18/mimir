import type { MailMessage } from '../domain/mailer.js';
import { escapeHtml } from './verification-email.js';

export const PASSWORD_RESET_EMAIL_SUBJECT = 'Reset your Mimir password';

/** The link the web's `/reset-password` page reads; the token is base64url, so it needs no escaping. */
export function passwordResetLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
}

export function buildPasswordResetEmail(input: { to: string; name: string; appUrl: string; token: string }): MailMessage {
  const link = passwordResetLink(input.appUrl, input.token);
  const text = [
    `Hi ${input.name},`,
    '',
    'Choose a new password for your Mimir account:',
    link,
    '',
    'The link works once and expires in 1 hour. If you did not ask to reset your password, ignore this email.',
  ].join('\n');
  const href = escapeHtml(link);
  const html = [
    `<p>Hi ${escapeHtml(input.name)},</p>`,
    '<p>Choose a new password for your Mimir account:</p>',
    `<p><a href="${href}">Reset my password</a></p>`,
    `<p>Or open this link: ${href}</p>`,
    '<p>The link works once and expires in 1 hour. If you did not ask to reset your password, ignore this email.</p>',
  ].join('\n');
  return { to: input.to, subject: PASSWORD_RESET_EMAIL_SUBJECT, html, text };
}
