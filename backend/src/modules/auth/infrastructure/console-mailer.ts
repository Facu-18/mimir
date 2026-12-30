import type { MailMessage, Mailer } from '../domain/mailer.js';

/** Development stand-in when RESEND_API_KEY is unset: prints the message (and so its link) instead of sending it. */
export class ConsoleMailer implements Mailer {
  constructor(private readonly logger: Pick<Console, 'info'> = console) {}

  async send({ to, subject, text }: MailMessage): Promise<void> {
    this.logger.info(`[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}`);
  }
}

/** Production without RESEND_API_KEY (sign-up off): there is no way to send, so every send fails. */
export class UnconfiguredMailer implements Mailer {
  async send(): Promise<void> {
    throw new Error('Email sending is not configured: set RESEND_API_KEY and MAIL_FROM');
  }
}
