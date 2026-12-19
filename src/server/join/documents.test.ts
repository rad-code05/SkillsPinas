import { describe, expect, it, vi } from "vitest";
import { finishProofUpload, startProofUpload, type ProofDeps } from "./documents";

const APP = "aaaaaaaa-0000-4000-8000-000000000001";
const ID1 = "11111111-1111-4111-8111-111111111111";
const PATH = `${APP}/id-${ID1}.jpg`;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PDF = new TextEncoder().encode("%PDF-1.7\n");

type Logs = [string, Record<string, string>][];

function deps(over: Partial<ProofDeps> = {}): ProofDeps & { logs: Logs } {
  const logs: Logs = [];
  return {
    applicationId: vi.fn(async () => APP),
    newId: () => ID1,
    storage: {
      signUpload: vi.fn(async (path: string) => ({ url: `https://store.example/upload/${path}?token=t` })),
      readHead: vi.fn(async () => ({ bytes: JPEG })),
      remove: vi.fn(async () => true),
    },
    store: {
      reserve: vi.fn(async () => ({ data: "reserved", error: null })),
      record: vi.fn(async () => ({ data: [{ outcome: "recorded", previous_path: null }], error: null })),
    },
    log: (message, detail) => logs.push([message, detail]),
    logs,
    ...over,
  };
}

describe("startProofUpload", () => {
  it("signs an upload in the application's folder under a new name", async () => {
    const d = deps();
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 2048 }, d)).toEqual({
      kind: "ready",
      path: PATH,
      uploadUrl: `https://store.example/upload/${PATH}?token=t`,
    });
    expect(d.store.reserve).toHaveBeenCalledWith("id", PATH);
    expect(d.storage.signUpload).toHaveBeenCalledWith(PATH);
  });

  it("answers rate-limited, signing nothing, after too many uploads in an hour", async () => {
    const d = deps();
    d.store.reserve = vi.fn(async () => ({ data: "rate_limited", error: null }));
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "rate-limited" });
    expect(d.storage.signUpload).not.toHaveBeenCalled();
  });

  it("answers not-open when the database says the application is closed", async () => {
    const d = deps();
    d.store.reserve = vi.fn(async () => ({ data: "not_open", error: null }));
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "not-open" });
    expect(d.storage.signUpload).not.toHaveBeenCalled();
  });

  it("fails, logging only the code, when the reservation errs or answers oddly", async () => {
    for (const answer of [{ data: null, error: { code: "42501" } }, { data: "maybe", error: null }]) {
      const d = deps();
      d.store.reserve = vi.fn(async () => answer);
      expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "failed" });
      expect(d.storage.signUpload).not.toHaveBeenCalled();
      expect(JSON.stringify(d.logs)).not.toContain(APP);
    }
  });

  it("names the file by its type", async () => {
    const d = deps();
    const result = await startProofUpload({ kind: "oath", type: "application/pdf", size: 9 }, d);
    expect(result).toMatchObject({ kind: "ready", path: `${APP}/oath-${ID1}.pdf` });
  });

  it.each([
    [{ kind: "selfie", type: "image/jpeg", size: 10 }],
    [{ kind: "id", type: "image/gif", size: 10 }],
    [{ kind: "id", type: "image/jpeg", size: 0 }],
    [{ kind: "id", type: "image/jpeg", size: 10 * 1024 * 1024 + 1 }],
    [{ kind: "id", type: "image/jpeg", size: 1.5 }],
    ["id"],
    [null],
  ])("refuses input that breaks the rules: %j", async (input) => {
    const d = deps();
    expect(await startProofUpload(input, d)).toEqual({ kind: "invalid" });
    expect(d.storage.signUpload).not.toHaveBeenCalled();
  });

  it("answers not-open without an unfinished application", async () => {
    const d = deps({ applicationId: vi.fn(async () => null) });
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "not-open" });
  });

  it("fails, logging no path, when Storage won't sign", async () => {
    const d = deps();
    d.storage.signUpload = vi.fn(async () => null);
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "failed" });
    expect(JSON.stringify(d.logs)).not.toContain(APP);
  });

  it("fails when reading the application throws", async () => {
    const d = deps({ applicationId: vi.fn(async () => Promise.reject(new Error("db down"))) });
    expect(await startProofUpload({ kind: "id", type: "image/jpeg", size: 10 }, d)).toEqual({ kind: "failed" });
  });
});

describe("finishProofUpload", () => {
  it("records a real file", async () => {
    const d = deps();
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "recorded", type: "image/jpeg" });
    expect(d.store.record).toHaveBeenCalledWith("id", PATH);
    expect(d.storage.remove).not.toHaveBeenCalled();
  });

  it("deletes the file it replaces", async () => {
    const old = `${APP}/id-22222222-2222-4222-8222-222222222222.png`;
    const d = deps({ store: { ...deps().store, record: vi.fn(async () => ({ data: [{ outcome: "recorded", previous_path: old }], error: null })) } });
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "recorded", type: "image/jpeg" });
    expect(d.storage.remove).toHaveBeenCalledWith([old]);
  });

  it("still answers recorded when deleting the old file fails (the daily job finds it)", async () => {
    const old = `${APP}/id-22222222-2222-4222-8222-222222222222.png`;
    const d = deps({ store: { ...deps().store, record: vi.fn(async () => ({ data: [{ outcome: "recorded", previous_path: old }], error: null })) } });
    d.storage.remove = vi.fn(async () => false);
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "recorded", type: "image/jpeg" });
    expect(d.logs.map(([m]) => m)).toContain("join: replaced document not deleted");
  });

  it("deletes a file whose bytes aren't its type, and records nothing", async () => {
    const d = deps();
    d.storage.readHead = vi.fn(async () => ({ bytes: new TextEncoder().encode("<!doctype html>") }));
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "not-real" });
    expect(d.storage.remove).toHaveBeenCalledWith([PATH]);
    expect(d.store.record).not.toHaveBeenCalled();
  });

  it("refuses a real PDF sent as a .jpg (type and name must agree)", async () => {
    const d = deps();
    d.storage.readHead = vi.fn(async () => ({ bytes: PDF }));
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "not-real" });
  });

  it.each([
    [{ kind: "id", path: `${APP}/oath-${ID1}.jpg` }],
    [{ kind: "id", path: `bbbbbbbb-0000-4000-8000-000000000002/id-${ID1}.jpg` }],
    [{ kind: "id", path: `${APP}/id-${ID1}.exe` }],
    [{ kind: "id", path: `${APP}/../x/id-${ID1}.jpg` }],
    [{ kind: "id" }],
  ])("refuses a path that isn't this application's file of this kind: %j", async (input) => {
    const d = deps();
    expect(await finishProofUpload(input, d)).toEqual({ kind: "invalid" });
    expect(d.storage.readHead).not.toHaveBeenCalled();
  });

  it("answers missing when the upload never arrived", async () => {
    const d = deps();
    d.storage.readHead = vi.fn(async () => ({ missing: true as const }));
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "missing" });
  });

  it.each([
    ["missing", "missing"],
    ["not_open", "not-open"],
  ])("passes on the database's %s", async (outcome, kind) => {
    const d = deps({ store: { ...deps().store, record: vi.fn(async () => ({ data: [{ outcome, previous_path: null }], error: null })) } });
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind });
  });

  it("fails on a database error or an unexpected answer, logging only the code", async () => {
    for (const answer of [
      { data: null, error: { code: "42501" } },
      { data: [{ outcome: "something" }], error: null },
      { data: [], error: null },
    ]) {
      const d = deps({ store: { ...deps().store, record: vi.fn(async () => answer) } });
      expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "failed" });
      expect(JSON.stringify(d.logs)).not.toContain(APP);
    }
  });

  it("fails when reading the bytes fails", async () => {
    const d = deps();
    d.storage.readHead = vi.fn(async () => null);
    expect(await finishProofUpload({ kind: "id", path: PATH }, d)).toEqual({ kind: "failed" });
  });
});
