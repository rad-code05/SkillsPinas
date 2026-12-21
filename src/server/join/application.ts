import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { PROOF_KINDS, PROOF_TYPES, type ProofKind, type ProofType } from "@/lib/proof-files";

// The captain applicant's own application, for "My application" (canvas
// CaptainStatus) and for finishing the join after a later sign-in (story 2.2,
// slice 2.2.3). Read with the applicant's own session (RLS: own row, 2-step only).
//
// Files expire one by one (2.2.2's review): the daily cleanup deletes an unfinished
// application's file 24 hours after its upload, and "Send for checking" refuses files
// older than 23 hours. So before sending, each document is uploaded (still fresh),
// expired (upload again) or missing; after sending, each one sent is just "sent".

/** Same margin as submit_captain_application: one hour before the cleanup's 24. */
export const SENDABLE_HOURS = 23;

export type OpenStatus = "unfinished" | "awaiting_check" | "returned" | "rejected";

export type DocumentState =
  | { kind: ProofKind; state: "uploaded" | "sent"; type: ProofType; size: number; uploadedAt: string }
  | { kind: ProofKind; state: "expired" | "missing" };

export type ApplicationView = {
  status: OpenStatus;
  barangay: string;
  city: string;
  submittedAt: string | null;
  documents: DocumentState[];
};

type DocumentRow = { kind: ProofKind; mime_type: ProofType; size_bytes: number; created_at: string };

/** Each kind's state, in the join's order (pure; `now` from the caller). */
export function documentStates(status: OpenStatus, rows: readonly DocumentRow[], now: Date): DocumentState[] {
  return PROOF_KINDS.map((kind): DocumentState => {
    const row = rows.find((r) => r.kind === kind);
    if (!row) return { kind, state: "missing" };
    const file = { kind, type: row.mime_type, size: row.size_bytes, uploadedAt: row.created_at };
    if (status !== "unfinished") return { ...file, state: "sent" };
    const ageHours = (now.getTime() - new Date(row.created_at).getTime()) / 3_600_000;
    return ageHours < SENDABLE_HOURS ? { ...file, state: "uploaded" } : { kind, state: "expired" };
  });
}

const applicationRow = z.object({
  id: z.uuid(),
  status: z.enum(["unfinished", "awaiting_check", "returned", "rejected", "activated"]),
  submitted_at: z.string().nullable(),
  barangays: z.object({ name: z.string(), cities: z.object({ name: z.string() }) }),
});
const documentRow = z.object({
  kind: z.enum(PROOF_KINDS),
  mime_type: z.enum(Object.keys(PROOF_TYPES) as [ProofType, ...ProofType[]]),
  size_bytes: z.number().int(),
  created_at: z.string(),
});

/**
 * The applicant's open (or last rejected) application with its documents, or null
 * when there is none. Throws on a database error (the page shows its error card).
 */
export async function readOwnApplication(db: Db, userId: string, now: Date = new Date()): Promise<ApplicationView | null> {
  const { data, error } = await db
    .from("captain_applications")
    .select("id, status, submitted_at, barangays(name, cities(name))")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`application read failed (${error.code})`);
  const rows = z.array(applicationRow).parse(data);
  // Open ones are unique per person; otherwise the latest.
  const app = rows.find((r) => r.status !== "rejected") ?? rows[0];
  if (!app || app.status === "activated") return null;

  const docs = await db.from("application_documents").select("kind, mime_type, size_bytes, created_at").eq("application_id", app.id);
  if (docs.error) throw new Error(`documents read failed (${docs.error.code})`);
  return {
    status: app.status,
    barangay: app.barangays.name,
    city: app.barangays.cities.name,
    submittedAt: app.submitted_at,
    documents: documentStates(app.status, z.array(documentRow).parse(docs.data), now),
  };
}
