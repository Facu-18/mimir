import type { MailMessage } from '../domain/mailer.js';
import { renderEmailHtml, trimAppUrl } from './email-layout.js';

export const VERIFICATION_EMAIL_SUBJECT = 'Confirm your Mimir account';

/** The link the web's `/verify-email` page reads; the token is base64url, so it needs no escaping. */
export function verificationLink(appUrl: string, token: string): string {
  return `${trimAppUrl(appUrl)}/verify-email?token=${encodeURIComponent(token)}`;
}

export function buildVerificationEmail(input: { to: string; name: string; appUrl: string; token: string }): MailMessage {
  const link = verificationLink(input.appUrl, input.token);
  const footnote = 'The link works once and expires in 24 hours. If you did not sign up, ignore this email.';
  const text = [`Hi ${input.name},`, '', 'Confirm your email to finish creating your Mimir account:', link, '', footnote].join('\n');
  const html = renderEmailHtml({
    appUrl: input.appUrl,
    title: VERIFICATION_EMAIL_SUBJECT,
    preheader: 'One click to finish creating your Mimir account.',
    heading: 'Confirm your email',
    paragraphs: [`Hi ${input.name},`, 'Confirm your email to finish creating your Mimir account.'],
    action: { label: 'Confirm my email', href: link },
    footnote,
  });
  return { to: input.to, subject: VERIFICATION_EMAIL_SUBJECT, html, text };
}
