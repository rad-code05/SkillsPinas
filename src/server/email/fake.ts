import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EmailMessage, EmailSender } from "./types";

/** Unit tests: keeps every message in memory; `fail` makes the next sends fail. */
export function createMemorySender(): EmailSender & { sent: EmailMessage[]; fail: string | null } {
  const sender = {
    sent: [] as EmailMessage[],
    fail: null as string | null,
    async send(message: EmailMessage) {
      if (sender.fail) return { ok: false as const, code: sender.fail };
      sender.sent.push(message);
      return { ok: true as const };
    },
  };
  return sender;
}

/** Addresses the outbox refuses, so e2e can test a failed send (".invalid" is reserved, RFC 2606). */
export const OUTBOX_REFUSES = "@fail.invalid";

/**
 * e2e and previews before the domain is verified: writes each message as a JSON
 * file in `dir` (git-ignored `.outbox/` locally), where e2e reads the invite code.
 * Kept out of the database on purpose, so no table ever holds plain codes
 * (decision 2026-12-17). A file name never contains the address.
 */
export function createOutboxSender(dir: string): EmailSender {
  return {
    async send(message: EmailMessage) {
      if (message.to.endsWith(OUTBOX_REFUSES)) return { ok: false, code: "outbox:refused" };
      try {
        await mkdir(dir, { recursive: true });
        const file = path.join(dir, `${Date.now()}-${randomUUID()}.json`);
        await writeFile(file, JSON.stringify(message), { mode: 0o600 });
        return { ok: true };
      } catch {
        return { ok: false, code: "outbox:write-failed" };
      }
    },
  };
}

/** Production before Resend is set up: every send fails, so invites stay Not sent. */
export function createUnconfiguredSender(): EmailSender {
  return { send: async () => ({ ok: false, code: "email:not-configured" }) };
}
