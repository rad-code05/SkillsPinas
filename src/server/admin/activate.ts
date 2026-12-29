import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import type { Locale } from "@/i18n/routing";
import { isCalendarDate } from "@/lib/dilg-date";
import { captainActivatedEmail } from "@/server/email/captain-activated";
import type { EmailSender } from "@/server/email/types";
import { LANGUAGES } from "./invites";

// Activate (story 2.3, slice 2.3.2; canvas AdminBarangays): the admin ticks "Office
// confirmed with DILG on" with the date, and the application becomes activated, its
// applicant the barangay's captain. public.admin_activate_barangay decides who may
// (app.is_admin()), the state and the date range; this service reads the form, maps
// the outcome and emails the captain. The email failing never undoes the activation.

/** The form, as the browser sends it. Field order = the order errors are reported in. */
const activateInput = z.object({
  applicationId: z.uuid(),
  dilgConfirmed: z.literal("on"),
  dilgDate: z.string().refine(isCalendarDate),
});
export type ActivateField = "dilgConfirmed" | "dilgDate";

export type ActivateResult =
  /** Done; `emailed` false = the captain's email didn't go out (tell them by phone). */
  | { kind: "activated"; emailed: boolean }
  /** The tick or the date is missing (or the id is broken: reported as the tick). */
  | { kind: "invalid"; field: ActivateField }
  /** In the future or more than 60 days ago (Philippine time). */
  | { kind: "bad-date" }
  /** Not awaiting check any more (another admin decided, or the captain was returned). */
  | { kind: "wrong-state" }
  | { kind: "not-found" }
  /** The barangay has a captain already. */
  | { kind: "captain-taken" }
  | { kind: "failed" };

type DbError = { code?: string } | null;

export interface ActivateStore {
  activate(applicationId: string, dilgDate: string): PromiseLike<{ data: unknown; error: DbError }>;
}

export function supabaseActivateStore(db: Db): ActivateStore {
  return { activate: (id, date) => db.rpc("admin_activate_barangay", { p_application_id: id, p_dilg_confirmed_on: date }) };
}

const outcomeRow = z
  .array(
    z.object({
      outcome: z.enum(["activated", "not_found", "wrong_state", "bad_date", "captain_taken"]),
      full_name: z.string().nullable(),
      email: z.string().nullable(),
      language: z.enum(LANGUAGES).nullable(),
      barangay_name: z.string().nullable(),
      city_name: z.string().nullable(),
    }),
  )
  .length(1);

/** Where the captain's email links: the general sign-in in their language. */
export function captainSignInUrl(baseUrl: string, language: Locale): string {
  return `${baseUrl}/${language}/sign-in`;
}

export async function activateApplication(
  deps: { store: ActivateStore; email: EmailSender; baseUrl: string },
  form: Record<string, unknown>,
): Promise<ActivateResult> {
  const parsed = activateInput.safeParse(form);
  if (!parsed.success) {
    const bad = new Set(parsed.error.issues.map((i) => i.path[0]));
    return { kind: "invalid", field: bad.has("dilgConfirmed") || bad.has("applicationId") ? "dilgConfirmed" : "dilgDate" };
  }
  const { applicationId, dilgDate } = parsed.data;

  let answer: { data: unknown; error: DbError };
  try {
    answer = await deps.store.activate(applicationId, dilgDate);
  } catch (error) {
    console.error("admin activate: call failed", { code: errorName(error) });
    return { kind: "failed" };
  }
  if (answer.error) {
    console.error("admin activate: refused", { code: answer.error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const rows = outcomeRow.safeParse(answer.data);
  if (!rows.success) {
    console.error("admin activate: refused", { code: "unexpected-shape" });
    return { kind: "failed" };
  }
  const row = rows.data[0];
  switch (row.outcome) {
    case "not_found":
      return { kind: "not-found" };
    case "wrong_state":
      return { kind: "wrong-state" };
    case "bad_date":
      return { kind: "bad-date" };
    case "captain_taken":
      return { kind: "captain-taken" };
  }

  // Activated: the database has committed. Now the email.
  const { full_name: fullName, email, language, barangay_name: barangay, city_name: city } = row;
  if (!fullName || !email || !language || !barangay || !city) {
    console.error("admin activate: email skipped", { application: applicationId, code: "missing-fields" });
    return { kind: "activated", emailed: false };
  }
  let message: ReturnType<typeof captainActivatedEmail>;
  try {
    message = captainActivatedEmail({ locale: language, fullName, barangay, city, signInUrl: captainSignInUrl(deps.baseUrl, language) });
  } catch (error) {
    console.error("admin activate: email render failed", { application: applicationId, code: errorName(error) });
    return { kind: "activated", emailed: false };
  }
  // One activation per application: the key makes a retried send a no-op.
  const sent = await deps.email.send({ to: email, ...message, idempotencyKey: `captain-activated/${applicationId}` });
  if (!sent.ok) {
    console.error("admin activate: email failed", { application: applicationId, code: sent.code });
    return { kind: "activated", emailed: false };
  }
  return { kind: "activated", emailed: true };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}
