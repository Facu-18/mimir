import type { MailMessage, Mailer } from '../../src/modules/auth/domain/mailer.js';

/** Records every message instead of sending it; set `failure` to make `send` reject. */
export class FakeMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  failure: Error | undefined;

  async send(message: MailMessage): Promise<void> {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }

  /** The verification token in the link of the last verification message sent to this address. */
  lastTokenFor(email: string): string {
    return this.lastLinkToken(email, /verify-email\?token=([A-Za-z0-9_-]+)/, 'verification');
  }

  /** The reset token in the link of the last password reset message sent to this address. */
  lastResetTokenFor(email: string): string {
    return this.lastLinkToken(email, /reset-password\?token=([A-Za-z0-9_-]+)/, 'password reset');
  }

  private lastLinkToken(email: string, pattern: RegExp, kind: string): string {
    const message = [...this.sent]
      .reverse()
      .find((candidate) => candidate.to === email && pattern.test(candidate.text));
    const token = message?.text.match(pattern)?.[1];
    if (!token) throw new Error(`no ${kind} email was sent to ${email}`);
    return token;
  }
}
