// A file's real type from its first bytes ("magic bytes"), for uploads (story 2.2).
// Three types need no package. A name or a Content-Type header proves nothing; these
// bytes start every real file of the type.

export type SniffedType = "image/jpeg" | "image/png" | "application/pdf";

/** How many leading bytes sniffFileType() needs. */
export const SNIFF_BYTES = 16;

const SIGNATURES: [SniffedType, (b: Uint8Array) => boolean][] = [
  // JPEG: SOI marker FF D8 then the next marker's FF.
  ["image/jpeg", (b) => starts(b, [0xff, 0xd8, 0xff])],
  // PNG: the fixed 8-byte signature.
  ["image/png", (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  // PDF: "%PDF-".
  ["application/pdf", (b) => starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])],
];

export function sniffFileType(bytes: Uint8Array): SniffedType | null {
  return SIGNATURES.find(([, matches]) => matches(bytes))?.[0] ?? null;
}

function starts(bytes: Uint8Array, prefix: number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((value, i) => bytes[i] === value);
}
