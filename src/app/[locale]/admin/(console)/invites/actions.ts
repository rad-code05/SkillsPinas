"use server";

import { refresh } from "next/cache";
import { inviteCaptain, supabaseInviteStore, type InviteResult } from "@/server/admin/invites";
import { currentUserDb, requireRole } from "@/server/auth";
import { appBaseUrl, emailSender } from "@/server/email/config";

/** `seq` grows with every answer, so the form can tell a new answer from an old one. */
export type InviteFormState = { seq: number; result: InviteResult | null };

/**
 * The invite form's Server Action: a thin wrapper over inviteCaptain(). Server
 * Actions are public endpoints, so it checks the role itself; the database checks
 * again (app.is_admin()) in every function it calls.
 */
export async function sendInviteAction(previous: InviteFormState, form: FormData): Promise<InviteFormState> {
  await requireRole("admin");
  const db = await currentUserDb();
  const result: InviteResult = db
    ? await inviteCaptain(
        { store: supabaseInviteStore(db), email: emailSender(), baseUrl: appBaseUrl() },
        {
          fullName: form.get("fullName"),
          email: form.get("email"),
          barangayId: form.get("barangayId"),
          language: form.get("language"),
        },
      )
    : { kind: "failed" };
  // A saved invite changes what the picker shows next to its barangay.
  if (result.kind === "sent" || result.kind === "not-sent") refresh();
  // `previous` comes back from the browser: don't trust its shape.
  const seq = typeof previous?.seq === "number" && Number.isSafeInteger(previous.seq) ? previous.seq + 1 : 1;
  return { seq, result };
}
