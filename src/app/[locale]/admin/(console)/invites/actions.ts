"use server";

import { refresh } from "next/cache";
import {
  inviteCaptain,
  resendInvite,
  revokeInvite,
  supabaseInviteStore,
  type InviteResult,
  type ResendResult,
  type RevokeResult,
} from "@/server/admin/invites";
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
  return { seq: nextSeq(previous), result };
}

export type RowActionResult =
  | { action: "resend"; result: ResendResult }
  | { action: "revoke"; result: RevokeResult }
  | { action: null; result: { kind: "invalid" } };
export type RowActionState = { seq: number; answer: RowActionResult | null };

/**
 * Resend or revoke one invite from the sent-invites list (slice 2.1.1): a thin
 * wrapper over resendInvite() / revokeInvite(). The confirmation happens in the
 * browser; the database checks the admin and the invite's state again.
 */
export async function inviteRowAction(previous: RowActionState, form: FormData): Promise<RowActionState> {
  await requireRole("admin");
  const intent = form.get("intent");
  const inviteId = form.get("inviteId");
  const db = await currentUserDb();
  let answer: RowActionResult;
  if (intent === "resend") {
    answer = {
      action: "resend",
      result: db
        ? await resendInvite({ store: supabaseInviteStore(db), email: emailSender(), baseUrl: appBaseUrl() }, { inviteId })
        : { kind: "failed" },
    };
  } else if (intent === "revoke") {
    answer = { action: "revoke", result: db ? await revokeInvite(supabaseInviteStore(db), { inviteId }) : { kind: "failed" } };
  } else {
    answer = { action: null, result: { kind: "invalid" } };
  }
  // Whatever happened, the list may be out of date (another admin, or this change).
  if (answer.result.kind !== "invalid") refresh();
  return { seq: nextSeq(previous), answer };
}

/** `previous` comes back from the browser: don't trust its shape. */
function nextSeq(previous: { seq?: unknown } | null | undefined): number {
  return typeof previous?.seq === "number" && Number.isSafeInteger(previous.seq) ? previous.seq + 1 : 1;
}
