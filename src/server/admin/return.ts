import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { PROOF_KINDS } from "@/lib/proof-files";
import { RETURN_NOTE_MAX, RETURN_REASONS } from "@/lib/return-reasons";
import { emailDecision, type DecisionEmailDeps } from "./decision-email";
import { LANGUAGES } from "./invites";

// Return with reasons (story 2.3, slice 2.3.3; canvas AdminBarangays): the admin picks
// one or more reasons, the documents the captain must send again, and an optional
// note (required for "Other"); the application goes back to the captain, who gets an
// email with the reasons and documents (never the note). public.admin_return_application
// decides who may (app.is_admin()), the state and the rules again; this service reads
// the form, maps the outcome and emails the captain. The email failing never undoes the return.

/** The form, as the browser sends it. Field order = the order errors are reported in. */
const returnInput = z
  .object({
    applicationId: z.uuid(),
    reasons: z.array(z.enum(RETURN_REASONS)).min(1),
    documents: z.array(z.enum(PROOF_KINDS)).min(1),
    note: z.string().trim().max(RETURN_NOTE_MAX),
  })
  .refine((v) => !v.reasons.includes("other") || v.note.length > 0, { path: ["note"] });
export type ReturnField = "reasons" | "documents" | "note";

export type ReturnResult =
  /** Done; `emailed` false = the captain's email didn't go out (send it again, or phone them). */
  | { kind: "returned"; emailed: boolean }
  /** No reason, no document, or the note (needed for "Other", at most 500 characters). */
  | { kind: "invalid"; field: ReturnField }
  /** Not awaiting check any more (another admin decided first). */
  | { kind: "wrong-state" }
  | { kind: "not-found" }
  | { kind: "failed" };

type DbError = { code?: string } | null;

export interface ReturnStore {
  returnApplication(applicationId: string, reasons: string[], documents: string[], note: string | null): PromiseLike<{ data: unknown; error: DbError }>;
}

export function supabaseReturnStore(db: Db): ReturnStore {
  return {
    returnApplication: (id, reasons, documents, note) =>
      db.rpc("admin_return_application", {
        p_application_id: id,
        p_reasons: reasons,
        p_documents: documents as (typeof PROOF_KINDS)[number][],
        // The generated type says string; the database takes null for "no note".
        p_note: note as string,
      }),
  };
}

const outcomeRow = z
  .array(
    z.object({
      outcome: z.enum(["returned", "not_found", "wrong_state", "invalid"]),
      full_name: z.string().nullable(),
      email: z.string().nullable(),
      language: z.enum(LANGUAGES).nullable(),
      barangay_name: z.string().nullable(),
      city_name: z.string().nullable(),
      returned_at: z.string().nullable(),
      has_note: z.boolean().nullable(),
    }),
  )
  .length(1);

export type ReturnDeps = Omit<DecisionEmailDeps, "store"> & { store: ReturnStore; emailStore: DecisionEmailDeps["store"] };

export async function returnApplication(deps: ReturnDeps, form: Record<string, unknown>): Promise<ReturnResult> {
  const parsed = returnInput.safeParse(form);
  if (!parsed.success) {
    const bad = new Set(parsed.error.issues.map((i) => i.path[0]));
    const field: ReturnField = bad.has("reasons") || bad.has("applicationId") ? "reasons" : bad.has("documents") ? "documents" : "note";
    return { kind: "invalid", field };
  }
  const { applicationId, reasons, documents, note } = parsed.data;

  let answer: { data: unknown; error: DbError };
  try {
    answer = await deps.store.returnApplication(applicationId, unique(reasons), unique(documents), note || null);
  } catch (error) {
    console.error("admin return: call failed", { code: error instanceof Error ? error.name : "unknown" });
    return { kind: "failed" };
  }
  if (answer.error) {
    console.error("admin return: refused", { code: answer.error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const rows = outcomeRow.safeParse(answer.data);
  if (!rows.success) {
    console.error("admin return: refused", { code: "unexpected-shape" });
    return { kind: "failed" };
  }
  const row = rows.data[0];
  switch (row.outcome) {
    case "not_found":
      return { kind: "not-found" };
    case "wrong_state":
      return { kind: "wrong-state" };
    case "invalid":
      // The browser and the schema above check the same rules: only a changed rule gets here.
      console.error("admin return: refused", { code: "invalid" });
      return { kind: "failed" };
  }

  // Returned: the database has committed. Now the email.
  const { full_name: fullName, email, language, barangay_name: barangay, city_name: city, returned_at: returnedAt } = row;
  if (!fullName || !email || !language || !barangay || !city || !returnedAt) {
    console.error("admin return: email skipped", { application: applicationId, code: "missing-fields" });
    return { kind: "returned", emailed: false };
  }
  const emailed = await emailDecision(
    { store: deps.emailStore, email: deps.email, baseUrl: deps.baseUrl },
    { status: "returned", applicationId, fullName, email, language, barangay, city, returnedAt, reasons: unique(reasons), documents: unique(documents), hasNote: row.has_note === true },
  );
  return { kind: "returned", emailed };
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
