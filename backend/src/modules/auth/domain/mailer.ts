export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends one email. Rejects when the message could not be handed to the provider. */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}
