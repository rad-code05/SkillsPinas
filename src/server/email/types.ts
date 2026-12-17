/** One email, ready to send. `html` is already escaped; `text` is the plain-text twin. */
export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /**
   * The same key for the same logical send: a retry with it never sends twice
   * (Resend keeps keys for 24 hours). One per invite and send.
   */
  idempotencyKey: string;
};

/** `code` is a machine-readable reason for the server log: never the address or the content. */
export type SendResult = { ok: true } | { ok: false; code: string };

/**
 * Our own seam over the email provider (CLAUDE.md: keep vendors swappable):
 * Resend in deployments, fakes in tests. Never throws: failures come back as results.
 */
export interface EmailSender {
  send(message: EmailMessage): Promise<SendResult>;
}
