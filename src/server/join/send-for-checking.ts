import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { PROOF_KINDS, type ProofKind } from "@/lib/proof-files";

// "Send for checking" on the join's documents step (story 2.2, slice 2.2.3), and "Send
// again for checking" for a returned application on My application (slice 2.3.3): the
// attestation tick, then submit_captain_application (unfinished → awaiting_check),
// then the admins' email "New application to check" (barangay and a sign-in link
// only). The application is sent even when the email fails: the admin's queue (2.3)
// lists it either way, and the log says the email failed. Logs carry outcomes and
// error codes only: never names, emails, ids or paths.

type DbError = { code?: string; hint?: string | null } | null;

export interface SendStore {
  submit(attested: boolean): Promise<{ data: unknown; error: DbError }>;
}

export type AdminNotice = { applicationId: string; barangay: string; city: string; sentAt: string };

export type SendDeps = {
  store: SendStore;
  /** Emails the admins; resolves false when the email couldn't be sent (never throws). */
  notifyAdmins: (notice: AdminNotice) => Promise<boolean>;
  log: (message: string, detail: Record<string, string>) => void;
};

export type SendResult =
  | { kind: "sent"; sentAt: string }
  | { kind: "files-expired"; kinds: ProofKind[] }
  /** Returned (slice 2.3.3): these named documents have no new file since the return. */
  | { kind: "not-replaced"; kinds: ProofKind[] }
  | { kind: "invalid" | "not-attested" | "id-missing" | "not-open" | "signed-out" | "failed" };

const input = z.object({ attested: z.boolean() });
const row = z.object({
  outcome: z.enum(["sent", "already_sent", "not_open", "not_attested", "files_expired", "not_replaced", "id_missing"]),
  kinds: z.array(z.enum(PROOF_KINDS)).nullable(),
  application_id: z.uuid().nullable(),
  barangay_name: z.string().nullable(),
  city_name: z.string().nullable(),
  sent_at: z.string().nullable(),
});

export async function sendForChecking(raw: unknown, deps: SendDeps): Promise<SendResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { kind: "invalid" };
  // Checked here too, so an unticked box never reaches the database.
  if (!parsed.data.attested) return { kind: "not-attested" };

  let result: { data: unknown; error: DbError };
  try {
    result = await deps.store.submit(true);
  } catch (err) {
    deps.log("join: send for checking failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
  if (result.error) {
    // Our own refusal: no active 2-step session (signed out in another tab, or it
    // expired). A bare 42501 is a missing grant: a failure, and logged.
    if (result.error.code === "42501" && result.error.hint === "session_required") return { kind: "signed-out" };
    deps.log("join: send for checking failed", { code: result.error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const rows = z.array(row).safeParse(result.data);
  const first = rows.success ? rows.data[0] : undefined;
  if (!first) {
    deps.log("join: send for checking failed", { code: "unexpected_result" });
    return { kind: "failed" };
  }

  switch (first.outcome) {
    case "not_open":
      return { kind: "not-open" };
    case "not_attested":
      return { kind: "not-attested" };
    case "id_missing":
      return { kind: "id-missing" };
    case "files_expired":
      return { kind: "files-expired", kinds: first.kinds ?? [] };
    case "not_replaced":
      return { kind: "not-replaced", kinds: first.kinds ?? [] };
    case "sent":
    case "already_sent": {
      if (!first.application_id || !first.barangay_name || !first.city_name || !first.sent_at) {
        deps.log("join: send for checking failed", { code: "unexpected_result" });
        return { kind: "failed" };
      }
      // Also on a retry (already_sent): the first email may have failed. The
      // idempotency key (application and time sent) stops a second copy.
      const emailed = await deps
        .notifyAdmins({ applicationId: first.application_id, barangay: first.barangay_name, city: first.city_name, sentAt: first.sent_at })
        .catch(() => false);
      deps.log("join: application sent for checking", { outcome: first.outcome, email: emailed ? "sent" : "failed" });
      return { kind: "sent", sentAt: first.sent_at };
    }
  }
}

/** The database side, acting as the signed-in applicant. */
export function supabaseSendStore(db: Db): SendStore {
  return {
    submit: async (attested) => {
      const { data, error } = await db.rpc("submit_captain_application", { p_attested: attested });
      return { data, error };
    },
  };
}
