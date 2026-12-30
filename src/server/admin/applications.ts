import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { BARANGAY_STATUSES, type BarangayStatus } from "@/lib/barangay-status";
import { PROOF_KINDS, PROOF_MAX_BYTES, PROOF_TYPES, type ProofKind, type ProofType } from "@/lib/proof-files";
import { RETURN_REASONS, type ReturnReason } from "@/lib/return-reasons";
import { SNIFF_BYTES, sniffFileType } from "@/server/files/file-type";

// The admin's application screen (story 2.3, slice 2.3.1; canvas AdminBarangays). The
// database decides who may read it (public.admin_barangay_application raises 42501
// unless app.is_admin(); Storage lets only admins and the applicant read the files).
//
// Files go through our server (decision 2026-12-29): it reads a file with the admin's
// own session through a 5-minute signed URL, checks the first bytes against the type
// recorded at upload (record_proof_document trusts our upload check; a captain calling
// it directly could record a mislabelled file of their own) and streams it with the
// checked type. The browser never gets a Storage link, so nothing can be forwarded.

/** How long the server's signed URL to a proof file lasts, in seconds. */
export const PROOF_LINK_SECONDS = 300;

const uuid = z.uuid();
/** A barangay id from the URL; anything else is "not found". */
export const barangayIdParam = (value: string): string | null => {
  const parsed = uuid.safeParse(value);
  return parsed.success ? parsed.data : null;
};
/** A document kind from the URL; anything else is "not found". */
export const proofKindParam = (value: string): ProofKind | null => {
  const parsed = z.enum(PROOF_KINDS).safeParse(value);
  return parsed.success ? parsed.data : null;
};

const proofType = z.enum(Object.keys(PROOF_TYPES) as [ProofType, ...ProofType[]]);
const documentJson = z.object({
  kind: z.enum(PROOF_KINDS),
  mime_type: proofType,
  size_bytes: z.number().int().min(1).max(PROOF_MAX_BYTES),
  storage_path: z.string().min(1),
  created_at: z.string(),
});
const row = z.object({
  barangay_id: z.uuid(),
  barangay_name: z.string(),
  city_name: z.string(),
  province_name: z.string(),
  is_test: z.boolean(),
  status: z.enum(BARANGAY_STATUSES),
  application_id: z.uuid().nullable(),
  application_status: z.enum(["awaiting_check", "returned", "rejected", "activated"]).nullable(),
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  attested_at: z.string().nullable(),
  submitted_at: z.string().nullable(),
  documents: z.array(documentJson).nullable(),
  dilg_confirmed_on: z.string().nullable(),
  decided_at: z.string().nullable(),
  decided_by_name: z.string().nullable(),
  decision_emailed_at: z.string().nullable(),
  return_reasons: z.array(z.enum(RETURN_REASONS)).nullable(),
  return_documents: z.array(z.enum(PROOF_KINDS)).nullable(),
  return_note: z.string().nullable(),
  returned_at: z.string().nullable(),
  returned_by_name: z.string().nullable(),
  resent_at: z.string().nullable(),
});

export type AdminDocument = { kind: ProofKind; type: ProofType; size: number } | { kind: ProofKind; type: null };

export type AdminApplication = {
  id: string;
  status: "awaiting_check" | "returned" | "rejected" | "activated";
  name: string;
  email: string;
  attestedAt: string | null;
  /** One entry per kind, in the join's order; type null = not uploaded. */
  documents: AdminDocument[];
  /**
   * The latest decision (slice 2.3.2): DILG date (YYYY-MM-DD), when, the admin's name (null
   * if their account is gone), and whether the captain's email about it went out (2.3.3).
   */
  decision: { dilgConfirmedOn: string | null; decidedAt: string; decidedBy: string | null; emailed: boolean } | null;
  /** The latest return (slice 2.3.3); `resentAt` set once the captain sent it again. */
  lastReturn: {
    reasons: ReturnReason[];
    documents: ProofKind[];
    note: string | null;
    returnedAt: string;
    returnedBy: string | null;
    resentAt: string | null;
  } | null;
};

export type AdminBarangayView = {
  id: string;
  name: string;
  city: string;
  province: string;
  isTest: boolean;
  status: BarangayStatus;
  application: AdminApplication | null;
};

export type ReadResult = { kind: "ok"; view: AdminBarangayView } | { kind: "not-found" } | { kind: "failed" };

type Answer = { data: unknown; error: { code?: string } | null };

export interface AdminApplicationSource {
  barangay(id: string): PromiseLike<Answer>;
  /** A short-lived signed URL to a proof file, made with the admin's own session. */
  signedUrl(path: string): PromiseLike<{ data: { signedUrl: string } | null; error: { message?: string; statusCode?: string | number } | null }>;
}

export function supabaseAdminApplications(db: Db): AdminApplicationSource {
  return {
    barangay: (id) => db.rpc("admin_barangay_application", { p_barangay_id: id }),
    signedUrl: (path) => db.storage.from("proof-of-office").createSignedUrl(path, PROOF_LINK_SECONDS),
  };
}

type Parsed = { view: AdminBarangayView; paths: Partial<Record<ProofKind, { path: string; type: ProofType }>> };

async function readRow(source: AdminApplicationSource, id: string): Promise<{ kind: "ok"; parsed: Parsed } | { kind: "not-found" } | { kind: "failed" }> {
  let answer: Answer;
  try {
    answer = await source.barangay(id);
  } catch {
    console.error("admin application: read failed", { code: "network" });
    return { kind: "failed" };
  }
  if (answer.error) {
    console.error("admin application: read failed", { code: answer.error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const rows = z.array(row).safeParse(answer.data);
  if (!rows.success) {
    console.error("admin application: read failed", { code: "unexpected-shape" });
    return { kind: "failed" };
  }
  const r = rows.data[0];
  if (!r) return { kind: "not-found" };

  const docs = r.documents ?? [];
  const application: AdminApplication | null =
    r.application_id && r.application_status && r.full_name !== null && r.email !== null
      ? {
          id: r.application_id,
          status: r.application_status,
          name: r.full_name,
          email: r.email,
          attestedAt: r.attested_at,
          documents: PROOF_KINDS.map((kind): AdminDocument => {
            const d = docs.find((x) => x.kind === kind);
            return d ? { kind, type: d.mime_type, size: d.size_bytes } : { kind, type: null };
          }),
          decision: r.decided_at
            ? { dilgConfirmedOn: r.dilg_confirmed_on, decidedAt: r.decided_at, decidedBy: r.decided_by_name, emailed: r.decision_emailed_at !== null }
            : null,
          lastReturn:
            r.returned_at && r.return_reasons && r.return_documents
              ? {
                  reasons: r.return_reasons,
                  documents: r.return_documents,
                  note: r.return_note,
                  returnedAt: r.returned_at,
                  returnedBy: r.returned_by_name,
                  resentAt: r.resent_at,
                }
              : null,
        }
      : null;
  return {
    kind: "ok",
    parsed: {
      view: { id: r.barangay_id, name: r.barangay_name, city: r.city_name, province: r.province_name, isTest: r.is_test, status: r.status, application },
      paths: Object.fromEntries(docs.map((d) => [d.kind, { path: d.storage_path, type: d.mime_type }])),
    },
  };
}

/** One barangay and its latest sent application, for the application screen. */
export async function readBarangayApplication(source: AdminApplicationSource, id: string): Promise<ReadResult> {
  const result = await readRow(source, id);
  return result.kind === "ok" ? { kind: "ok", view: result.parsed.view } : result;
}

export type OpenResult =
  | { kind: "ok"; type: ProofType; body: ReadableStream<Uint8Array> }
  | { kind: "not-found" }
  | { kind: "mismatch" }
  | { kind: "failed" };

/** The file name the browser shows: the kind only, never the captain's or the upload's name. */
export const proofFileName = (kind: ProofKind, type: ProofType) => `${kind}.${PROOF_TYPES[type]}`;

/**
 * One proof document, for an admin: its first bytes must match the recorded type, and
 * it is streamed as that type (at most PROOF_MAX_BYTES). `fetchFile` is fetch, or a
 * fake in tests.
 */
export async function openProofDocument(
  source: AdminApplicationSource,
  id: string,
  kind: ProofKind,
  fetchFile: (url: string) => Promise<Response> = fetchWithHeaderTimeout,
  stallMs: number = STALL_MS,
): Promise<OpenResult> {
  const result = await readRow(source, id);
  if (result.kind !== "ok") return result;
  if (!result.parsed.view.application) return { kind: "not-found" };
  const file = result.parsed.paths[kind];
  if (!file) return { kind: "not-found" };

  let url: string;
  try {
    const signed = await source.signedUrl(file.path);
    if (signed.error || !signed.data) {
      // Storage answers 404 "Object not found" for a file that is gone (e.g. the cleanup
      // removed it): the admin is told it isn't there, not to try again.
      if (isStorageNotFound(signed.error)) return { kind: "not-found" };
      console.error("admin application: file link failed", { kind });
      return { kind: "failed" };
    }
    url = signed.data.signedUrl;
  } catch {
    console.error("admin application: file link failed", { kind, code: "network" });
    return { kind: "failed" };
  }

  let response: Response;
  try {
    response = await fetchFile(url);
  } catch {
    console.error("admin application: file read failed", { kind, code: "network" });
    return { kind: "failed" };
  }
  if (!response.ok || !response.body) {
    console.error("admin application: file read failed", { kind, status: response.status });
    return { kind: "failed" };
  }

  const reader = response.body.getReader();
  const head = await readHead(reader, stallMs);
  if (head === null) {
    void reader.cancel().catch(() => {});
    console.error("admin application: file read failed", { kind, code: "stream" });
    return { kind: "failed" };
  }
  if (sniffFileType(head) !== file.type) {
    // Not awaited: undici's cancel can stay pending once the body has been read to its
    // end (seen with the local Storage, 2026-12-29), which hung the whole request.
    void reader.cancel().catch(() => {});
    console.error("admin application: file type mismatch", { kind });
    return { kind: "mismatch" };
  }
  return { kind: "ok", type: file.type, body: passOn(head, reader, stallMs) };
}

/** How long Storage may take to start answering, or to send the next piece, in ms. */
export const STALL_MS = 30_000;

/**
 * fetch with a limit on the headers only: a signal on fetch would also cut a body that is
 * still flowing to an admin on slow data (the stream reads only as fast as the browser
 * takes it). A stalled body is caught by passOn's idle timer instead.
 */
async function fetchWithHeaderTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STALL_MS);
  try {
    return await fetch(url, { cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isStorageNotFound(error: { message?: string; statusCode?: string | number } | null): boolean {
  return !!error && (String(error.statusCode) === "404" || /not found/i.test(error.message ?? ""));
}

/** Rejects if `promise` takes longer than `ms`. */
function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("stalled")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Reads until SNIFF_BYTES are in hand (or the file ends); null on a stream error. */
async function readHead(reader: ReadableStreamDefaultReader<Uint8Array>, stallMs: number): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (length < SNIFF_BYTES) {
      const { done, value } = await within(reader.read(), stallMs);
      if (done) break;
      parts.push(value);
      length += value.length;
    }
  } catch {
    return null;
  }
  const head = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    head.set(p, at);
    at += p.length;
  }
  return head;
}

/** The bytes already read, then the rest; stops with an error past PROOF_MAX_BYTES. */
function passOn(head: Uint8Array, reader: ReadableStreamDefaultReader<Uint8Array>, stallMs: number): ReadableStream<Uint8Array> {
  let sent = 0;
  let headSent = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        // A piece that doesn't come within STALL_MS ends the stream (the browser shows a
        // failed load, not a request that never ends).
        chunk = headSent ? await within(reader.read(), stallMs) : { done: false, value: head };
      } catch (err) {
        void reader.cancel().catch(() => {});
        controller.error(err);
        return;
      }
      headSent = true;
      if (chunk.done) {
        controller.close();
        return;
      }
      sent += chunk.value.length;
      if (sent > PROOF_MAX_BYTES) {
        void reader.cancel().catch(() => {});
        controller.error(new Error("proof file larger than the limit"));
        return;
      }
      controller.enqueue(chunk.value);
    },
    // The admin closed the tab: let go of Storage without waiting (see the mismatch path).
    cancel(reason) {
      void reader.cancel(reason).catch(() => {});
    },
  });
}
