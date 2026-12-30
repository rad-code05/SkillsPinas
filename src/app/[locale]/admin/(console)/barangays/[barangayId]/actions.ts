"use server";

import { refresh } from "next/cache";
import { activateApplication, supabaseActivateStore, type ActivateResult } from "@/server/admin/activate";
import { sendDecisionEmailAgain, supabaseDecisionEmailStore, type EmailAgainResult } from "@/server/admin/decision-email";
import { returnApplication, supabaseReturnStore, type ReturnResult } from "@/server/admin/return";
import { currentUserDb, requireRole } from "@/server/auth";
import { appBaseUrl, emailSender } from "@/server/email/config";

/** `seq` grows with every answer, so the form can tell a new answer from an old one. */
export type ActivateFormState = { seq: number; result: ActivateResult | null };
export type ReturnFormState = { seq: number; result: ReturnResult | null };
export type EmailAgainState = { seq: number; result: EmailAgainResult | null };

// The application screen's decisions (slices 2.3.2–2.3.3): thin wrappers over the
// services. Server Actions are public endpoints, so each checks the role itself; the
// database checks again (app.is_admin()) and decides the state.

/** Activate (slice 2.3.2). */
export async function activateAction(previous: ActivateFormState, form: FormData): Promise<ActivateFormState> {
  await requireRole("admin");
  const db = await currentUserDb();
  const result: ActivateResult = db
    ? await activateApplication(
        { store: supabaseActivateStore(db), emailStore: supabaseDecisionEmailStore(db), email: emailSender(), baseUrl: appBaseUrl() },
        { applicationId: form.get("applicationId"), dilgConfirmed: form.get("dilgConfirmed"), dilgDate: form.get("dilgDate") },
      )
    : { kind: "failed" };
  // Activated, or decided elsewhere meanwhile: the page shows where it stands now.
  if (result.kind === "activated" || result.kind === "wrong-state" || result.kind === "captain-taken") refresh();
  return { seq: nextSeq(previous), result };
}

/** Return with reasons (slice 2.3.3). */
export async function returnAction(previous: ReturnFormState, form: FormData): Promise<ReturnFormState> {
  await requireRole("admin");
  const db = await currentUserDb();
  const note = form.get("note");
  const result: ReturnResult = db
    ? await returnApplication(
        { store: supabaseReturnStore(db), emailStore: supabaseDecisionEmailStore(db), email: emailSender(), baseUrl: appBaseUrl() },
        {
          applicationId: form.get("applicationId"),
          reasons: form.getAll("reasons"),
          documents: form.getAll("documents"),
          note: typeof note === "string" ? note : "",
        },
      )
    : { kind: "failed" };
  if (result.kind === "returned" || result.kind === "wrong-state") refresh();
  return { seq: nextSeq(previous), result };
}

/** "Send the email again" for the latest decision (slice 2.3.3). */
export async function emailAgainAction(previous: EmailAgainState, form: FormData): Promise<EmailAgainState> {
  await requireRole("admin");
  const db = await currentUserDb();
  const result: EmailAgainResult = db
    ? await sendDecisionEmailAgain({ store: supabaseDecisionEmailStore(db), email: emailSender(), baseUrl: appBaseUrl() }, form.get("applicationId"))
    : { kind: "failed" };
  if (result.kind !== "failed") refresh();
  return { seq: nextSeq(previous), result };
}

/** `previous` comes back from the browser: don't trust its shape. */
function nextSeq(previous: { seq?: unknown } | null | undefined): number {
  return typeof previous?.seq === "number" && Number.isSafeInteger(previous.seq) ? previous.seq + 1 : 1;
}
