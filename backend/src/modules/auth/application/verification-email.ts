import type { MailMessage } from '../domain/mailer.js';

export const VERIFICATION_EMAIL_SUBJECT = 'Confirm your Mimir account';

/** The link the web's `/verify-email` page reads; the token is base64url, so it needs no escaping. */
export function verificationLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
}

export function buildVerificationEmail(input: { to: string; name: string; appUrl: string; token: string }): MailMessage {
  const link = verificationLink(input.appUrl, input.token);
  const text = [
    `Hi ${input.name},`,
    '',
    'Confirm your email to finish creating your Mimir account:',
    link,
    '',
    'The link works once and expires in 24 hours. If you did not sign up, ignore this email.',
  ].join('\n');
  const href = escapeHtml(link);
  const html = [
    `<p>Hi ${escapeHtml(input.name)},</p>`,
    '<p>Confirm your email to finish creating your Mimir account:</p>',
    `<p><a href="${href}">Confirm my email</a></p>`,
    `<p>Or open this link: ${href}</p>`,
    '<p>The link works once and expires in 24 hours. If you did not sign up, ignore this email.</p>',
  ].join('\n');
  return { to: input.to, subject: VERIFICATION_EMAIL_SUBJECT, html, text };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
