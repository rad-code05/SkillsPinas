import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { SNIFF_BYTES, sniffFileType } from "@/server/files/file-type";
import { PROOF_KINDS, PROOF_MAX_BYTES, PROOF_TYPES, type ProofKind, type ProofType } from "@/lib/proof-files";

// Proof of office uploads on the join's documents step (story 2.2, slice 2.2.2).
// 1. start: the browser says what it will send (kind, type, size); we reserve the path
//    `<application id>/<kind>-<new uuid>.<ext>` (reserve_proof_upload: at most 15 an
//    hour per application, the rate limit) and sign an upload to it with the captain's
//    own session (Storage checks the folder policy, which needs the reservation, then).
//    The file goes from the browser straight to the private bucket: never through our
//    functions.
// 2. finish: we read the stored file's first bytes; a file that isn't the type its
//    name says is deleted, a real one is recorded (record_proof_document), and the
//    file it replaces is deleted.
// Logs carry outcomes and error codes only: never paths, ids or names.

export const PROOF_BUCKET = "proof-of-office";

type DbError = { code?: string } | null;

export interface ProofStorage {
  /** A signed upload URL for this path, or null when Storage refuses. */
  signUpload(path: string): Promise<{ url: string } | null>;
  /** The file's first bytes; missing when there is no such file; null on any other failure. */
  readHead(path: string, count: number): Promise<{ bytes: Uint8Array } | { missing: true } | null>;
  /** Deletes the files (the captain's own session); false on failure. */
  remove(paths: string[]): Promise<boolean>;
}

export interface ProofStore {
  reserve(kind: ProofKind, path: string): Promise<{ data: unknown; error: DbError }>;
  record(kind: ProofKind, path: string): Promise<{ data: unknown; error: DbError }>;
}

export type ProofDeps = {
  /** The signed-in applicant's unfinished application, or null. */
  applicationId: () => Promise<string | null>;
  newId: () => string;
  storage: ProofStorage;
  store: ProofStore;
  log: (message: string, detail: Record<string, string>) => void;
};

export type StartResult =
  | { kind: "ready"; path: string; uploadUrl: string }
  | { kind: "invalid" | "not-open" | "signed-out" | "rate-limited" | "failed" };
export type FinishResult = { kind: "recorded"; type: ProofType } | { kind: "invalid" | "not-real" | "missing" | "not-open" | "signed-out" | "failed" };

const kind = z.enum(PROOF_KINDS);
const startInput = z.object({
  kind,
  type: z.enum(Object.keys(PROOF_TYPES) as [ProofType, ...ProofType[]]),
  size: z.number().int().min(1).max(PROOF_MAX_BYTES),
});
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^(${UUID})/(id|oath|proclamation)-${UUID}\\.(jpg|png|pdf)$`);
const finishInput = z.object({ kind, path: z.string().max(200).regex(PATH) });
const recordRow = z.object({
  outcome: z.enum(["recorded", "missing", "not_open"]),
  previous_path: z.string().nullable(),
});
const reserveAnswer = z.enum(["reserved", "rate_limited", "not_open"]);
const TYPE_BY_EXTENSION = Object.fromEntries(Object.entries(PROOF_TYPES).map(([type, ext]) => [ext, type])) as Record<string, ProofType>;

export async function startProofUpload(input: unknown, deps: ProofDeps): Promise<StartResult> {
  const parsed = startInput.safeParse(input);
  if (!parsed.success) return { kind: "invalid" };
  try {
    const appId = await deps.applicationId();
    if (!appId) return { kind: "not-open" };
    const path = `${appId}/${parsed.data.kind}-${deps.newId()}.${PROOF_TYPES[parsed.data.type]}`;
    const { data, error } = await deps.store.reserve(parsed.data.kind, path);
    if (error) {
      deps.log("join: upload not reserved", { code: error.code ?? "unknown" });
      return { kind: "failed" };
    }
    const answer = reserveAnswer.safeParse(data);
    if (!answer.success) {
      deps.log("join: reserve returned an unexpected answer", {});
      return { kind: "failed" };
    }
    if (answer.data === "rate_limited") return { kind: "rate-limited" };
    if (answer.data === "not_open") return { kind: "not-open" };
    const signed = await deps.storage.signUpload(path);
    if (!signed) {
      deps.log("join: upload not signed", {});
      return { kind: "failed" };
    }
    return { kind: "ready", path, uploadUrl: signed.url };
  } catch (err) {
    deps.log("join: upload start failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
}

export async function finishProofUpload(input: unknown, deps: ProofDeps): Promise<FinishResult> {
  const parsed = finishInput.safeParse(input);
  if (!parsed.success) return { kind: "invalid" };
  const { kind: docKind, path } = parsed.data;
  const [, folder, pathKind, extension] = PATH.exec(path)!;
  if (pathKind !== docKind) return { kind: "invalid" };

  try {
    const appId = await deps.applicationId();
    if (!appId) return { kind: "not-open" };
    if (folder !== appId) return { kind: "invalid" };

    const head = await deps.storage.readHead(path, SNIFF_BYTES);
    if (!head) {
      deps.log("join: uploaded file not readable", {});
      return { kind: "failed" };
    }
    if ("missing" in head) return { kind: "missing" };
    const expected = TYPE_BY_EXTENSION[extension!];
    if (sniffFileType(head.bytes) !== expected) {
      if (!(await deps.storage.remove([path]))) deps.log("join: refused file not deleted", {});
      return { kind: "not-real" };
    }

    const { data, error } = await deps.store.record(docKind, path);
    if (error) {
      deps.log("join: document not recorded", { code: error.code ?? "unknown" });
      return { kind: "failed" };
    }
    const row = z.array(recordRow).length(1).safeParse(data);
    if (!row.success) {
      deps.log("join: record returned an unexpected shape", {});
      return { kind: "failed" };
    }
    const answer = row.data[0]!;
    if (answer.outcome === "missing") return { kind: "missing" };
    if (answer.outcome === "not_open") return { kind: "not-open" };
    if (answer.previous_path && !(await deps.storage.remove([answer.previous_path]))) {
      // The daily cleanup deletes files no row points to.
      deps.log("join: replaced document not deleted", {});
    }
    return { kind: "recorded", type: expected! };
  } catch (err) {
    deps.log("join: upload finish failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
}

/** Storage through the captain's own session: the bucket's policies decide. */
export function supabaseProofStorage(db: Db): ProofStorage {
  const bucket = () => db.storage.from(PROOF_BUCKET);
  return {
    async signUpload(path) {
      const { data, error } = await bucket().createSignedUploadUrl(path);
      return error || !data ? null : { url: data.signedUrl };
    },
    async readHead(path, count) {
      const { data, error } = await bucket().createSignedUrl(path, 60);
      if (error || !data) return isNotFound(error) ? { missing: true } : null;
      const response = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${count - 1}` }, cache: "no-store" });
      if (response.status === 404 || response.status === 400) return { missing: true };
      if (!response.ok) return null;
      return { bytes: await readFirst(response, count) };
    },
    async remove(paths) {
      const { error } = await bucket().remove(paths);
      return !error;
    },
  };
}

export function supabaseProofStore(db: Db): ProofStore {
  return {
    reserve: async (docKind, path) => db.rpc("reserve_proof_upload", { p_kind: docKind, p_path: path }),
    record: async (docKind, path) => db.rpc("record_proof_document", { p_kind: docKind, p_path: path }),
  };
}

function isNotFound(error: unknown): boolean {
  const e = error as { statusCode?: string | number; status?: number; message?: string } | null;
  return String(e?.statusCode ?? e?.status ?? "") === "404" || /not.?found/i.test(e?.message ?? "");
}

/**
 * The first `count` bytes. Storage honours Range (206, a few bytes); if a server
 * ignored it, the whole file (at most 10 MB, the bucket's limit) is read once.
 * Not a stream reader: cancelling the rest of a body inside Next's fetch never
 * settles (found in 2.2.2; docs/gotchas.md).
 */
async function readFirst(response: Response, count: number): Promise<Uint8Array> {
  return new Uint8Array(await response.arrayBuffer()).subarray(0, count);
}
