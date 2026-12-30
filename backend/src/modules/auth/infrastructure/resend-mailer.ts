import type { MailMessage, Mailer } from '../domain/mailer.js';

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export interface ResendMailerOptions {
  apiKey: string;
  /** The sender, for example `Mimir <no-reply@example.com>`; its domain must be verified in Resend. */
  from: string;
  /** Defaults to 10 seconds. */
  timeoutMs?: number;
}

/** Sends through Resend's HTTP API with plain fetch. */
export class ResendMailer implements Mailer {
  constructor(private readonly options: ResendMailerOptions) {}

  async send({ to, subject, html, text }: MailMessage): Promise<void> {
    let response: Response;
    try {
      response = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.options.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: this.options.from, to: [to], subject, html, text }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch (error) {
      throw new Error('Resend request failed', { cause: error });
    }
    if (!response.ok) {
      // The body names the problem (for example an unverified domain) and never echoes the key.
      const detail = await response.text().catch(() => '');
      throw new Error(`Resend answered ${response.status}${detail ? `: ${detail.slice(0, 500)}` : ''}`);
    }
  }
}
