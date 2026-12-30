import type { MailMessage } from '../domain/mailer.js';
import { renderEmailHtml, trimAppUrl } from './email-layout.js';

export const PASSWORD_RESET_EMAIL_SUBJECT = 'Reset your Mimir password';

/** The link the web's `/reset-password` page reads; the token is base64url, so it needs no escaping. */
export function passwordResetLink(appUrl: string, token: string): string {
  return `${trimAppUrl(appUrl)}/reset-password?token=${encodeURIComponent(token)}`;
}

export function buildPasswordResetEmail(input: { to: string; name: string; appUrl: string; token: string }): MailMessage {
  const link = passwordResetLink(input.appUrl, input.token);
  const footnote = 'The link works once and expires in 1 hour. If you did not ask to reset your password, ignore this email.';
  const text = [`Hi ${input.name},`, '', 'Choose a new password for your Mimir account:', link, '', footnote].join('\n');
  const html = renderEmailHtml({
    appUrl: input.appUrl,
    title: PASSWORD_RESET_EMAIL_SUBJECT,
    preheader: 'Choose a new password for your Mimir account.',
    heading: 'Reset your password',
    paragraphs: [`Hi ${input.name},`, 'Choose a new password for your Mimir account.'],
    action: { label: 'Reset my password', href: link },
    footnote,
  });
  return { to: input.to, subject: PASSWORD_RESET_EMAIL_SUBJECT, html, text };
}
