/**
 * The one layout every Mimir email uses, in the app's light theme. Email clients ignore
 * stylesheets and most modern CSS, so it is a table layout with inline styles only, and the
 * logo is a PNG served by the web app (Gmail and Outlook do not render SVG).
 */

/** The web's light-theme tokens (`web/src/styles/tokens.css`); keep them in step. */
const palette = {
  base: '#ffffff',
  panel: '#f5f5f7',
  ink: '#19191d',
  soft: '#494950',
  dim: '#63636d',
} as const;

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, Roboto, Helvetica, Arial, sans-serif";

/** Lives in `web/public/email/`, so `APP_URL` must be the deployed web origin for it to load. */
export const EMAIL_LOGO_PATH = '/email/mimir-logo.png';

export interface EmailContent {
  appUrl: string;
  /** The subject, also the document title. */
  title: string;
  /** The inbox preview line, hidden in the body. */
  preheader: string;
  heading: string;
  /** Plain-text paragraphs; they are escaped here. */
  paragraphs: readonly string[];
  action: { label: string; href: string };
  /** Small print under the button, such as when the link expires. */
  footnote: string;
}

export function trimAppUrl(appUrl: string): string {
  return appUrl.replace(/\/+$/, '');
}

export function renderEmailHtml(content: EmailContent): string {
  const href = escapeHtml(content.action.href);
  const logo = escapeHtml(`${trimAppUrl(content.appUrl)}${EMAIL_LOGO_PATH}`);
  const paragraphs = content.paragraphs
    .map((text) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${palette.soft};">${escapeHtml(text)}</p>`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(content.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${palette.base};font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${palette.base};">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td style="padding:0 0 24px;">
<img src="${logo}" width="48" height="48" alt="Mimir" style="display:block;width:48px;height:48px;border:0;border-radius:12px;">
</td></tr>
<tr><td style="background-color:${palette.panel};border-radius:20px;padding:32px;">
<h1 style="margin:0 0 16px;font-size:24px;line-height:30px;font-weight:700;color:${palette.ink};">${escapeHtml(content.heading)}</h1>
${paragraphs}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
<tr><td style="border-radius:999px;background-color:${palette.ink};">
<a href="${href}" style="display:inline-block;padding:12px 24px;border-radius:999px;background-color:${palette.ink};color:${palette.base};font-size:16px;line-height:20px;font-weight:600;text-decoration:none;">${escapeHtml(content.action.label)}</a>
</td></tr>
</table>
<p style="margin:0 0 8px;font-size:13px;line-height:18px;color:${palette.dim};">${escapeHtml(content.footnote)}</p>
<p style="margin:0;font-size:13px;line-height:18px;color:${palette.dim};word-break:break-all;">If the button does not work, open this link: <a href="${href}" style="color:${palette.ink};">${href}</a></p>
</td></tr>
<tr><td style="padding:24px 0 0;">
<p style="margin:0;font-size:12px;line-height:16px;color:${palette.dim};">Mimir · Free-form notes that turn into tasks.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
