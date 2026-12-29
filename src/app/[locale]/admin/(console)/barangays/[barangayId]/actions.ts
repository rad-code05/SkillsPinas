"use server";

import { refresh } from "next/cache";
import { activateApplication, supabaseActivateStore, type ActivateResult } from "@/server/admin/activate";
import { currentUserDb, requireRole } from "@/server/auth";
import { appBaseUrl, emailSender } from "@/server/email/config";

/** `seq` grows with every answer, so the form can tell a new answer from an old one. */
export type ActivateFormState = { seq: number; result: ActivateResult | null };

/**
 * Activate (slice 2.3.2): a thin wrapper over activateApplication(). Server Actions
 * are public endpoints, so it checks the role itself; the database checks again
 * (app.is_admin()) and decides the state and the date.
 */
export async function activateAction(previous: ActivateFormState, form: FormData): Promise<ActivateFormState> {
  await requireRole("admin");
  const db = await currentUserDb();
  const result: ActivateResult = db
    ? await activateApplication(
        { store: supabaseActivateStore(db), email: emailSender(), baseUrl: appBaseUrl() },
        { applicationId: form.get("applicationId"), dilgConfirmed: form.get("dilgConfirmed"), dilgDate: form.get("dilgDate") },
      )
    : { kind: "failed" };
  // Activated, or decided elsewhere meanwhile: the page shows where it stands now.
  if (result.kind === "activated" || result.kind === "wrong-state" || result.kind === "captain-taken") refresh();
  return { seq: nextSeq(previous), result };
}

/** `previous` comes back from the browser: don't trust its shape. */
function nextSeq(previous: { seq?: unknown } | null | undefined): number {
  return typeof previous?.seq === "number" && Number.isSafeInteger(previous.seq) ? previous.seq + 1 : 1;
}
