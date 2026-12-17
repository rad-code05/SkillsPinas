import { Resend } from "resend";
import type { EmailMessage, EmailSender, SendResult } from "./types";

/** The part of the Resend client we use, so tests can pass a stand-in. */
export type ResendEmails = Pick<Resend["emails"], "send">;

/**
 * Sends through Resend. `emails.send` returns `{ data, error }` and doesn't throw
 * for API errors, so the error is checked; a throw (bug, network) is caught too.
 * Only Resend's error name is reported, never its message (it can echo the address).
 */
export function createResendSender(options: { from: string; emails: ResendEmails }): EmailSender {
  return {
    async send(message: EmailMessage): Promise<SendResult> {
      try {
        const { error } = await options.emails.send(
          { from: options.from, to: [message.to], subject: message.subject, html: message.html, text: message.text },
          { idempotencyKey: message.idempotencyKey },
        );
        return error ? { ok: false, code: `resend:${error.name}` } : { ok: true };
      } catch {
        return { ok: false, code: "resend:threw" };
      }
    },
  };
}

export function resendEmails(apiKey: string): ResendEmails {
  return new Resend(apiKey).emails;
}
