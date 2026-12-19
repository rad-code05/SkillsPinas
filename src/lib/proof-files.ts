// Proof of office files (story 2.2): the rules both the browser (before an upload
// starts) and the server (before it signs one) apply. The bucket enforces the same
// size and types; the server's byte check (src/server/files/file-type.ts) decides.

export const PROOF_KINDS = ["id", "oath", "proclamation"] as const;
export type ProofKind = (typeof PROOF_KINDS)[number];
/** Only the government ID is required (decided 2026-12-16). */
export const REQUIRED_PROOF_KINDS: readonly ProofKind[] = ["id"];

export const PROOF_MAX_BYTES = 10 * 1024 * 1024;

export const PROOF_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
} as const;
export type ProofType = keyof typeof PROOF_TYPES;

/** What the file picker offers: types and extensions, so iPhones send JPEG. */
export const PROOF_ACCEPT = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";

export type PrecheckResult = { ok: true; type: ProofType } | { ok: false; reason: "empty" | "too-big" | "heic" | "wrong-type" };

const BY_EXTENSION: Record<string, ProofType> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", pdf: "application/pdf" };

/**
 * The type we upload a picked file as. The browser's own type wins when it is one
 * of ours; some phones send an empty type, so the extension is the fallback.
 * HEIC gets its own answer (the captain is told to choose a JPG or a screenshot).
 */
export function precheckProofFile(file: { name: string; type: string; size: number }): PrecheckResult {
  const extension = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1]?.toLowerCase() ?? "";
  const type = file.type.toLowerCase();
  if (type === "image/heic" || type === "image/heif" || extension === "heic" || extension === "heif") {
    return { ok: false, reason: "heic" };
  }
  const known: ProofType | undefined = type in PROOF_TYPES ? (type as ProofType) : type === "" ? BY_EXTENSION[extension] : undefined;
  if (!known) return { ok: false, reason: "wrong-type" };
  if (file.size <= 0) return { ok: false, reason: "empty" };
  if (file.size > PROOF_MAX_BYTES) return { ok: false, reason: "too-big" };
  return { ok: true, type: known };
}
