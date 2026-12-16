import { describe, expect, it, vi } from "vitest";
import { BARANGAY_PAGE_SIZE, listBarangaysForAdmin, pageFromParam, type AdminBarangaysSource } from "./barangays";

const row = (n: number, total = 335) => ({
  barangay_id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  barangay_name: `Barangay ${n}`,
  city_name: "City of Surigao",
  province_name: "Surigao del Norte",
  total_count: total,
});

const source = (answer: Awaited<ReturnType<AdminBarangaysSource["list"]>>): AdminBarangaysSource => ({
  list: vi.fn(async () => answer),
});

describe("pageFromParam", () => {
  it.each([
    [undefined, 1],
    ["", 1],
    ["1", 1],
    ["7", 7],
    [" 3 ", 3],
    ["0", 1],
    ["-2", 1],
    ["2.5", 1],
    ["abc", 1],
    ["1e3", 1],
    ["99999999999", 1],
    [["4", "5"], 4],
  ] as const)("%j → page %i", (value, page) => {
    expect(pageFromParam(value as string | string[] | undefined)).toBe(page);
  });
});

describe("listBarangaysForAdmin", () => {
  it("returns one page of rows with the total and the page count", async () => {
    const src = source({ data: [row(1), row(2)], error: null });
    const result = await listBarangaysForAdmin(src, 1);
    expect(src.list).toHaveBeenCalledWith({ page: 1 });
    expect(result).toEqual({
      kind: "ok",
      page: 1,
      total: 335,
      pageCount: 7,
      from: 1,
      to: 2,
      rows: [
        { id: row(1).barangay_id, name: "Barangay 1", city: "City of Surigao", province: "Surigao del Norte" },
        { id: row(2).barangay_id, name: "Barangay 2", city: "City of Surigao", province: "Surigao del Norte" },
      ],
    });
  });

  it("numbers the rows of a later page", async () => {
    const rows = Array.from({ length: BARANGAY_PAGE_SIZE }, (_, i) => row(51 + i));
    const result = await listBarangaysForAdmin(source({ data: rows, error: null }), 2);
    expect(result).toMatchObject({ kind: "ok", page: 2, from: 51, to: 100, pageCount: 7 });
  });

  it("says when the page is past the end (no rows, so no total)", async () => {
    expect(await listBarangaysForAdmin(source({ data: [], error: null }), 9)).toEqual({ kind: "past-end" });
  });

  it("returns an empty list on page 1 when nothing matches", async () => {
    expect(await listBarangaysForAdmin(source({ data: [], error: null }), 1)).toEqual({ kind: "empty" });
  });

  it("maps the database's refusal (42501) to failed, with the code in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await listBarangaysForAdmin(source({ data: null, error: { code: "42501", message: "admins only" } }), 1)).toEqual({
      kind: "failed",
    });
    expect(log).toHaveBeenCalledWith("admin barangays: list failed", { code: "42501" });
    log.mockRestore();
  });

  it("maps any other error to failed and logs only the error code", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await listBarangaysForAdmin(source({ data: null, error: { code: "PGRST301", message: "details" } }), 1);
    expect(result).toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledWith("admin barangays: list failed", { code: "PGRST301" });
    log.mockRestore();
  });

  it("treats a thrown error (offline) as failed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const src: AdminBarangaysSource = { list: async () => Promise.reject(new TypeError("fetch failed")) };
    expect(await listBarangaysForAdmin(src, 1)).toEqual({ kind: "failed" });
    log.mockRestore();
  });

  it("refuses rows that don't match the expected shape", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = { ...row(1), total_count: "lots" };
    expect(await listBarangaysForAdmin(source({ data: [bad], error: null }), 1)).toEqual({ kind: "failed" });
    log.mockRestore();
  });
});
