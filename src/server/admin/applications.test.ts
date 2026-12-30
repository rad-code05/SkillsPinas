import { afterEach, describe, expect, it, vi } from "vitest";
import {
  barangayIdParam,
  openProofDocument,
  proofFileName,
  proofKindParam,
  readBarangayApplication,
  type AdminApplicationSource,
} from "./applications";

const ID = "6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
const APP = "aaaaaaaa-0000-4000-8000-000000000001";
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1];
const PDF = [...Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0")];

const baseRow = {
  barangay_id: ID,
  barangay_name: "Masagana-Test",
  city_name: "Bayan-Test",
  province_name: "Bukidnon",
  is_test: true,
  status: "awaiting_check",
  application_id: APP,
  application_status: "awaiting_check",
  full_name: "Juana Dela Cruz-Test",
  email: "juana@example.com",
  attested_at: "2026-12-28T07:59:00+00:00",
  submitted_at: "2026-12-28T08:00:00+00:00",
  documents: [
    { kind: "id", mime_type: "image/jpeg", size_bytes: 1000, storage_path: `${APP}/id-x.jpg`, created_at: "2026-12-28T07:00:00+00:00" },
    { kind: "proclamation", mime_type: "application/pdf", size_bytes: 2000, storage_path: `${APP}/proclamation-x.pdf`, created_at: "2026-12-28T07:10:00+00:00" },
  ],
  dilg_confirmed_on: null,
  decided_at: null,
  decided_by_name: null,
  decision_emailed_at: null,
  return_reasons: null,
  return_documents: null,
  return_note: null,
  returned_at: null,
  returned_by_name: null,
  resent_at: null,
};

function source(over: Partial<{ data: unknown; error: { code?: string } | null; signed: { data: { signedUrl: string } | null; error: { message?: string; statusCode?: string } | null } }> = {}) {
  const signedUrl = vi.fn(async (path: string) => over.signed ?? { data: { signedUrl: `https://storage.test/${path}?token=t` }, error: null });
  const src: AdminApplicationSource = {
    barangay: vi.fn(async () => ({ data: "data" in over ? over.data : [baseRow], error: over.error ?? null })),
    signedUrl,
  };
  return { src, signedUrl };
}

function streamOf(...chunks: number[][]) {
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(new Uint8Array(ch));
      c.close();
    },
  });
}

async function readAll(body: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(body).arrayBuffer());
}

afterEach(() => vi.restoreAllMocks());

describe("URL params", () => {
  it("accepts a uuid and a known kind only", () => {
    expect(barangayIdParam(ID)).toBe(ID);
    expect(barangayIdParam("1606707001")).toBeNull();
    expect(barangayIdParam("../x")).toBeNull();
    expect(proofKindParam("oath")).toBe("oath");
    expect(proofKindParam("selfie")).toBeNull();
  });

  it("names a file by its kind and checked type only", () => {
    expect(proofFileName("id", "image/jpeg")).toBe("id.jpg");
    expect(proofFileName("proclamation", "application/pdf")).toBe("proclamation.pdf");
  });
});

describe("readBarangayApplication", () => {
  it("returns the barangay, its status and the application with one entry per kind", async () => {
    const { src } = source();
    const result = await readBarangayApplication(src, ID);
    expect(result).toEqual({
      kind: "ok",
      view: {
        id: ID,
        name: "Masagana-Test",
        city: "Bayan-Test",
        province: "Bukidnon",
        isTest: true,
        status: "awaiting_check",
        application: {
          id: APP,
          status: "awaiting_check",
          name: "Juana Dela Cruz-Test",
          email: "juana@example.com",
          attestedAt: "2026-12-28T07:59:00+00:00",
          documents: [
            { kind: "id", type: "image/jpeg", size: 1000 },
            { kind: "oath", type: null },
            { kind: "proclamation", type: "application/pdf", size: 2000 },
          ],
          decision: null,
          lastReturn: null,
        },
      },
    });
  });

  it("returns the activation record (slice 2.3.2)", async () => {
    const { src } = source({
      data: [
        {
          ...baseRow,
          status: "activated",
          application_status: "activated",
          dilg_confirmed_on: "2026-12-27",
          decided_at: "2026-12-29T03:00:00+00:00",
          decided_by_name: "Ana Reyes",
        },
      ],
    });
    const result = await readBarangayApplication(src, ID);
    expect(result.kind === "ok" && result.view.application?.decision).toEqual({
      dilgConfirmedOn: "2026-12-27",
      decidedAt: "2026-12-29T03:00:00+00:00",
      decidedBy: "Ana Reyes",
      emailed: false,
    });
  });

  it("returns whether the decision's email went out, and the latest return (slice 2.3.3)", async () => {
    const { src } = source({
      data: [
        {
          ...baseRow,
          status: "returned",
          application_status: "returned",
          decided_at: "2026-12-30T03:00:00+00:00",
          decided_by_name: "Ana Reyes",
          decision_emailed_at: "2026-12-30T03:00:01+00:00",
          return_reasons: ["unreadable", "other"],
          return_documents: ["id"],
          return_note: "The ID photo is blurry.",
          returned_at: "2026-12-30T03:00:00+00:00",
          returned_by_name: "Ana Reyes",
        },
      ],
    });
    const result = await readBarangayApplication(src, ID);
    const app = result.kind === "ok" ? result.view.application : null;
    expect(app?.decision?.emailed).toBe(true);
    expect(app?.lastReturn).toEqual({
      reasons: ["unreadable", "other"],
      documents: ["id"],
      note: "The ID photo is blurry.",
      returnedAt: "2026-12-30T03:00:00+00:00",
      returnedBy: "Ana Reyes",
      resentAt: null,
    });
  });

  it("fails on a return reason it doesn't know", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source({ data: [{ ...baseRow, return_reasons: ["not_the_holder"], return_documents: ["id"], returned_at: "2026-12-30T03:00:00+00:00" }] });
    await expect(readBarangayApplication(src, ID)).resolves.toEqual({ kind: "failed" });
  });

  it("keeps the record when the deciding admin's account is gone", async () => {
    const { src } = source({
      data: [{ ...baseRow, status: "activated", application_status: "activated", dilg_confirmed_on: "2026-12-27", decided_at: "2026-12-29T03:00:00+00:00" }],
    });
    const result = await readBarangayApplication(src, ID);
    expect(result.kind === "ok" && result.view.application?.decision?.decidedBy).toBeNull();
  });

  it("never puts a storage path in the view", async () => {
    const { src } = source();
    expect(JSON.stringify(await readBarangayApplication(src, ID))).not.toContain("storage");
  });

  it("has no application when the barangay has none sent", async () => {
    const { src } = source({
      data: [{ ...baseRow, status: "invited", application_id: null, application_status: null, full_name: null, email: null, attested_at: null, submitted_at: null, documents: null }],
    });
    const result = await readBarangayApplication(src, ID);
    expect(result.kind === "ok" && result.view.application).toBeNull();
  });

  it("is not found for an unknown barangay", async () => {
    const { src } = source({ data: [] });
    expect(await readBarangayApplication(src, ID)).toEqual({ kind: "not-found" });
  });

  it("fails on a database error, logging only the code", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source({ error: { code: "42501" } });
    expect(await readBarangayApplication(src, ID)).toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledWith("admin application: read failed", { code: "42501" });
  });

  it("fails on an unexpected shape", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source({ data: [{ ...baseRow, status: "live" }] });
    expect(await readBarangayApplication(src, ID)).toEqual({ kind: "failed" });
  });

  it("fails when the call throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const src: AdminApplicationSource = {
      barangay: () => Promise.reject(new Error("offline")),
      signedUrl: vi.fn(),
    };
    expect(await readBarangayApplication(src, ID)).toEqual({ kind: "failed" });
  });
});

describe("openProofDocument", () => {
  it("streams the file with its checked type, through a signed URL of the stored path", async () => {
    const { src, signedUrl } = source();
    const fetchFile = vi.fn(async () => new Response(streamOf(JPEG.slice(0, 2), JPEG.slice(2), [9, 9, 9])));
    const result = await openProofDocument(src, ID, "id", fetchFile);
    expect(signedUrl).toHaveBeenCalledWith(`${APP}/id-x.jpg`);
    expect(fetchFile).toHaveBeenCalledWith(`https://storage.test/${APP}/id-x.jpg?token=t`);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.type).toBe("image/jpeg");
    expect([...(await readAll(result.body))]).toEqual([...JPEG, 9, 9, 9]);
  });

  it("serves a PDF as a PDF", async () => {
    const { src } = source();
    const result = await openProofDocument(src, ID, "proclamation", async () => new Response(streamOf(PDF)));
    expect(result.kind === "ok" && result.type).toBe("application/pdf");
  });

  it("refuses a file whose first bytes don't match the recorded type", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source();
    const result = await openProofDocument(src, ID, "id", async () => new Response(streamOf([...Buffer.from("<html><script>x")])));
    expect(result).toEqual({ kind: "mismatch" });
    expect(log).toHaveBeenCalledWith("admin application: file type mismatch", { kind: "id" });
  });

  it("answers a mismatch even when the stream's cancel never settles (undici, seen 2026-12-29)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source();
    const stuck = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([...Buffer.from("<html><script>alert(1)")]));
      },
      cancel: () => new Promise<void>(() => {}),
    });
    expect(await openProofDocument(src, ID, "id", async () => new Response(stuck))).toEqual({ kind: "mismatch" });
  });

  it("refuses a file shorter than a signature", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source();
    expect(await openProofDocument(src, ID, "id", async () => new Response(streamOf([0xff, 0xd8])))).toEqual({ kind: "mismatch" });
  });

  it("is not found for a kind that wasn't uploaded", async () => {
    const { src, signedUrl } = source();
    expect(await openProofDocument(src, ID, "oath", vi.fn())).toEqual({ kind: "not-found" });
    expect(signedUrl).not.toHaveBeenCalled();
  });

  it("is not found without a sent application", async () => {
    const { src } = source({
      data: [{ ...baseRow, application_id: null, application_status: null, full_name: null, email: null, documents: null }],
    });
    expect(await openProofDocument(src, ID, "id", vi.fn())).toEqual({ kind: "not-found" });
  });

  it("is not found when Storage no longer has the file (e.g. the cleanup removed it)", async () => {
    const { src } = source({ signed: { data: null, error: { message: "Object not found", statusCode: "404" } } });
    expect(await openProofDocument(src, ID, "id", vi.fn())).toEqual({ kind: "not-found" });
  });

  it("fails when Storage refuses the link for another reason", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source({ signed: { data: null, error: { message: "permission denied", statusCode: "403" } } });
    expect(await openProofDocument(src, ID, "id", vi.fn())).toEqual({ kind: "failed" });
  });

  it("passes on a slow body whole, as long as each piece comes within the stall limit", async () => {
    const { src } = source();
    const pieces = [JPEG, [1, 2], [3, 4], [5, 6], [7, 8]];
    const slow = new ReadableStream<Uint8Array>({
      async pull(c) {
        await new Promise((r) => setTimeout(r, 10));
        const next = pieces.shift();
        if (next) c.enqueue(new Uint8Array(next));
        else c.close();
      },
    });
    // 10 ms pieces against a 500 ms limit: wide enough for a busy runner's timer drift.
    const result = await openProofDocument(src, ID, "id", async () => new Response(slow), 500);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect((await readAll(result.body)).length).toBe(JPEG.length + 8);
  });

  it("ends a body that stalls past the limit with an error, not a request that never ends", async () => {
    const { src } = source();
    let sent = false;
    const stalls = new ReadableStream<Uint8Array>({
      pull(c) {
        if (!sent) {
          sent = true;
          c.enqueue(new Uint8Array(JPEG));
        }
        return new Promise(() => {});
      },
    });
    const result = await openProofDocument(src, ID, "id", async () => new Response(stalls), 50);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") await expect(readAll(result.body)).rejects.toThrow("stalled");
  });

  it("fails when the first bytes never come", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source();
    const silent = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) });
    expect(await openProofDocument(src, ID, "id", async () => new Response(silent), 50)).toEqual({ kind: "failed" });
  });

  it("fails when the file can't be read, logging no URL", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { src } = source();
    expect(await openProofDocument(src, ID, "id", async () => new Response("gone", { status: 404 }))).toEqual({ kind: "failed" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("token");
    expect(await openProofDocument(src, ID, "id", () => Promise.reject(new Error("reset")))).toEqual({ kind: "failed" });
  });

  it("stops a stream that runs past 10 MB", async () => {
    const { src } = source();
    const big = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(JPEG));
        c.enqueue(new Uint8Array(10 * 1024 * 1024));
        c.close();
      },
    });
    const result = await openProofDocument(src, ID, "id", async () => new Response(big));
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") await expect(readAll(result.body)).rejects.toThrow();
  });
});
