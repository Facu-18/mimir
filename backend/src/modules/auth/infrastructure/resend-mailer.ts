import { Resend } from 'resend';
import type { MailMessage, Mailer } from '../domain/mailer.js';

/** The part of the Resend SDK client this adapter uses, so tests can pass a stand-in. */
export interface ResendClient {
  emails: {
    send(payload: { from: string; to: string[]; subject: string; html: string; text: string }): Promise<unknown>;
  };
}

export interface ResendMailerOptions {
  apiKey: string;
  /** The sender, for example `Mimir <no-reply@example.com>`; its domain must be verified in Resend. */
  from: string;
  /** Defaults to the official SDK client built from `apiKey`. */
  client?: ResendClient;
}

interface SdkError {
  name?: string;
  statusCode?: number | null;
  message?: string;
}

/** Sends through the official Resend SDK. */
export class ResendMailer implements Mailer {
  private readonly client: ResendClient;

  constructor(private readonly options: ResendMailerOptions) {
    this.client = options.client ?? new Resend(options.apiKey);
  }

  async send({ to, subject, html, text }: MailMessage): Promise<void> {
    let answer: unknown;
    try {
      answer = await this.client.emails.send({ from: this.options.from, to: [to], subject, html, text });
    } catch (error) {
      throw new Error('Resend request failed', { cause: error });
    }
    // The SDK returns API errors (an unverified domain, a bad key, a quota) instead of throwing them.
    const error = (answer as { error?: SdkError | null } | null)?.error;
    if (error) {
      const status = error.statusCode ?? 'error';
      throw new Error(`Resend answered ${status} ${error.name ?? 'unknown_error'}: ${error.message ?? ''}`.trim());
    }
  }
}
