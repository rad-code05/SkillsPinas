import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import type { Locale } from "@/i18n/routing";
import { PROOF_KINDS, type ProofKind } from "@/lib/proof-files";
import { RETURN_REASONS, type ReturnReason } from "@/lib/return-reasons";
import { captainActivatedEmail } from "@/server/email/captain-activated";
import { captainReturnedEmail } from "@/server/email/captain-returned";
import type { RenderedEmail } from "@/server/email/captain-invite";
import type { EmailSender } from "@/server/email/types";
import { LANGUAGES } from "./invites";

// The captain's email about the admin's decision (story 2.3, slices 2.3.2–2.3.3):
// activated or returned. Sent right after the decision; the database then records it
// (decision_emailed_at). When it didn't go out (the email failed, or the admin's
// answer was lost after the database committed: 2.3.2's review), the application
// screen offers "Send the email again", which reads the decision back and sends the
// same email with the same idempotency key, so a captain never gets two copies of one
// send. Logs carry outcomes and codes only: never names, emails or notes.

type DbError = { code?: string } | null;
type Answer = { data: unknown; error: DbError };

export type Decision = {
  applicationId: string;
  fullName: string;
  email: string;
  language: Locale;
  barangay: string;
  city: string;
} & ({ status: "activated" } | {
      status: "returned";
      returnedAt: string;
      reasons: readonly ReturnReason[];
      documents: readonly ProofKind[];
      /** Whether the return has a note (the note itself never goes in the email). */
      hasNote: boolean;
    });

export interface DecisionEmailStore {
  /** Marks this decision's email as sent; `decidedAt` pins a return to its own time. */
  markEmailed(applicationId: string, status: Decision["status"], decidedAt: string | null): PromiseLike<Answer>;
  /** What "Send the email again" needs (public.admin_decision_email). */
  read(applicationId: string): PromiseLike<Answer>;
}

export function supabaseDecisionEmailStore(db: Db): DecisionEmailStore {
  return {
    markEmailed: (id, status, decidedAt) =>
      db.rpc("admin_mark_decision_emailed", { p_application_id: id, p_status: status, ...(decidedAt ? { p_decided_at: decidedAt } : {}) }),
    read: (id) => db.rpc("admin_decision_email", { p_application_id: id }),
  };
}

export type DecisionEmailDeps = { store: DecisionEmailStore; email: EmailSender; baseUrl: string };

/** Where the captain's emails link: the general sign-in in their language. */
export function captainSignInUrl(baseUrl: string, language: Locale): string {
  return `${baseUrl}/${language}/sign-in`;
}

/** One key per decision: a return is keyed by its own time, so a later return emails again. */
export function decisionEmailKey(decision: Decision): string {
  return decision.status === "activated"
    ? `captain-activated/${decision.applicationId}`
    : `captain-returned/${decision.applicationId}/${Date.parse(decision.returnedAt)}`;
}

/** Sends the decision's email and records it. True when the email went out. Never throws. */
export async function emailDecision(deps: DecisionEmailDeps, decision: Decision): Promise<boolean> {
  const signInUrl = captainSignInUrl(deps.baseUrl, decision.language);
  let message: RenderedEmail;
  try {
    const common = { locale: decision.language, fullName: decision.fullName, barangay: decision.barangay, city: decision.city, signInUrl };
    message =
      decision.status === "activated"
        ? captainActivatedEmail(common)
        : captainReturnedEmail({ ...common, reasons: decision.reasons, documents: decision.documents, hasNote: decision.hasNote });
  } catch (error) {
    console.error("admin decision: email render failed", { decision: decision.status, application: decision.applicationId, code: errorName(error) });
    return false;
  }
  const sent = await deps.email.send({ to: decision.email, ...message, idempotencyKey: decisionEmailKey(decision) });
  if (!sent.ok) {
    console.error("admin decision: email failed", { decision: decision.status, application: decision.applicationId, code: sent.code });
    return false;
  }
  // The email went out; a failed mark only means the screen may still offer "Send the
  // email again", which the idempotency key makes harmless.
  try {
    const marked = await deps.store.markEmailed(decision.applicationId, decision.status, decision.status === "returned" ? decision.returnedAt : null);
    if (marked.error) console.error("admin decision: email not recorded", { decision: decision.status, application: decision.applicationId, code: marked.error.code ?? "unknown" });
  } catch (error) {
    console.error("admin decision: email not recorded", { decision: decision.status, application: decision.applicationId, code: errorName(error) });
  }
  return true;
}

export type EmailAgainResult =
  /** The email went out now, or had already gone out (another admin, or a late mark). */
  | { kind: "sent" }
  /** Not activated or returned any more (e.g. the captain sent it again meanwhile). */
  | { kind: "not-found" }
  | { kind: "failed" };

const againRow = z
  .array(
    z.object({
      status: z.enum(["activated", "returned"]),
      full_name: z.string(),
      email: z.string(),
      language: z.enum(LANGUAGES),
      barangay_name: z.string(),
      city_name: z.string(),
      decided_at: z.string(),
      emailed_at: z.string().nullable(),
      reasons: z.array(z.enum(RETURN_REASONS)).nullable(),
      documents: z.array(z.enum(PROOF_KINDS)).nullable(),
      has_note: z.boolean().nullable(),
    }),
  )
  .max(1);

/** "Send the email again" on the application screen. */
export async function sendDecisionEmailAgain(deps: DecisionEmailDeps, rawApplicationId: unknown): Promise<EmailAgainResult> {
  const id = z.uuid().safeParse(rawApplicationId);
  if (!id.success) return { kind: "not-found" };
  let answer: Answer;
  try {
    answer = await deps.store.read(id.data);
  } catch (error) {
    console.error("admin email again: read failed", { code: errorName(error) });
    return { kind: "failed" };
  }
  if (answer.error) {
    console.error("admin email again: read failed", { code: answer.error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const rows = againRow.safeParse(answer.data);
  if (!rows.success) {
    console.error("admin email again: read failed", { code: "unexpected-shape" });
    return { kind: "failed" };
  }
  const row = rows.data[0];
  if (!row) return { kind: "not-found" };
  if (row.emailed_at) return { kind: "sent" };
  // Accepted race (2.3.3 review): the captain may send it again between this read and
  // the send, and then gets the "returned" email once more while it awaits checking;
  // the mark below then changes nothing. Rare and harmless.

  const common = {
    applicationId: id.data,
    fullName: row.full_name,
    email: row.email,
    language: row.language,
    barangay: row.barangay_name,
    city: row.city_name,
  };
  let decision: Decision;
  if (row.status === "activated") {
    decision = { ...common, status: "activated" };
  } else {
    if (!row.reasons?.length || !row.documents?.length) {
      console.error("admin email again: read failed", { code: "return-missing" });
      return { kind: "failed" };
    }
    decision = { ...common, status: "returned", returnedAt: row.decided_at, reasons: row.reasons, documents: row.documents, hasNote: row.has_note === true };
  }
  return (await emailDecision(deps, decision)) ? { kind: "sent" } : { kind: "failed" };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}
