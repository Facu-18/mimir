import type { MailMessage, Mailer } from '../../src/modules/auth/domain/mailer.js';

/** Records every message instead of sending it; set `failure` to make `send` reject. */
export class FakeMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  failure: Error | undefined;

  async send(message: MailMessage): Promise<void> {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }

  /** The verification token in the link of the last message sent to this address. */
  lastTokenFor(email: string): string {
    const message = [...this.sent].reverse().find((candidate) => candidate.to === email);
    const token = message?.text.match(/verify-email\?token=([A-Za-z0-9_-]+)/)?.[1];
    if (!token) throw new Error(`no verification email was sent to ${email}`);
    return token;
  }
}
