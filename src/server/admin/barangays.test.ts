import { describe, expect, it, vi } from "vitest";
import {
  BARANGAY_PAGE_SIZE,
  filtersFromParams,
  listBarangaysForAdmin,
  listQuery,
  pageFromParam,
  resolveFilters,
  type AdminBarangaysSource,
  type PlaceOptions,
} from "./barangays";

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

const SDN = "1606700000";
const OTHER = "0102800000";
const SURIGAO = "1606724000";
const DAPA = "1606706000";
const places: PlaceOptions = {
  provinces: [
    { code: OTHER, name: "Ilocos Norte" },
    { code: SDN, name: "Surigao del Norte" },
  ],
  cities: [
    { code: SURIGAO, name: "City of Surigao", provinceCode: SDN },
    { code: DAPA, name: "Dapa", provinceCode: SDN },
  ],
};

describe("filtersFromParams", () => {
  it("reads search, province and city", () => {
    expect(filtersFromParams({ q: "  Taft  ", province: SDN, city: SURIGAO })).toEqual({ q: "Taft", province: SDN, city: SURIGAO });
  });

  it.each([
    ["an empty search", { q: "   " }],
    ["a search of accent marks only (folds to nothing)", { q: "́̃" }],
    ["a search over 100 characters", { q: "a".repeat(101) }],
    ["a province that isn't a 10-digit code", { province: "16067" }],
    ["a city with letters", { city: "16067240ab" }],
    ["a city with a pattern", { city: "%" }],
  ])("drops %s", (_, params) => {
    expect(filtersFromParams(params)).toEqual({});
  });

  it("keeps 100 characters, folds inner spaces and takes the first of repeated values", () => {
    expect(filtersFromParams({ q: ["a  b", "c"], province: [SDN, OTHER] })).toEqual({ q: "a b", province: SDN });
    expect(filtersFromParams({ q: "a".repeat(100) }).q).toHaveLength(100);
  });
});

describe("resolveFilters", () => {
  it("keeps a city inside its province", () => {
    expect(resolveFilters({ province: SDN, city: DAPA }, places)).toEqual({ province: SDN, city: DAPA });
  });

  it("fills in the province of a city given alone", () => {
    expect(resolveFilters({ city: DAPA, q: "x" }, places)).toEqual({ q: "x", province: SDN, city: DAPA });
  });

  it("drops a city outside the chosen province, keeping the province", () => {
    expect(resolveFilters({ province: OTHER, city: DAPA }, places)).toEqual({ province: OTHER });
  });

  it("drops an unknown province and an unknown city", () => {
    expect(resolveFilters({ province: "9999999999", city: "8888888888" }, places)).toEqual({});
  });
});

describe("listQuery", () => {
  it("leaves out empty filters and page 1", () => {
    expect(listQuery({})).toEqual({});
    expect(listQuery({ q: "Taft", city: SURIGAO, province: SDN }, 2)).toEqual({ q: "Taft", province: SDN, city: SURIGAO, page: "2" });
  });
});

describe("listBarangaysForAdmin with filters", () => {
  it("passes the codes and the folded search to the database", async () => {
    const src = source({ data: [row(1, 1)], error: null });
    await listBarangaysForAdmin(src, 1, { q: "  OSMEÑA ", province: SDN, city: DAPA });
    expect(src.list).toHaveBeenCalledWith({ page: 1, provinceCode: SDN, cityCode: DAPA, search: "osmena" });
  });

  it("gives the unfiltered total when the filters match nothing", async () => {
    const list = vi
      .fn<AdminBarangaysSource["list"]>()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [row(1)], error: null });
    const result = await listBarangaysForAdmin({ list }, 1, { q: "Lahug" });
    expect(result).toEqual({ kind: "no-match", total: 335 });
    expect(list).toHaveBeenLastCalledWith({ page: 1 });
  });

  it("fails when the unfiltered count fails", async () => {
    const list = vi
      .fn<AdminBarangaysSource["list"]>()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "57014" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await listBarangaysForAdmin({ list }, 1, { city: DAPA })).toEqual({ kind: "failed" });
  });

  it("makes no extra call when nothing is filtered", async () => {
    const src = source({ data: [], error: null });
    expect(await listBarangaysForAdmin(src, 1)).toEqual({ kind: "empty" });
    expect(src.list).toHaveBeenCalledTimes(1);
  });
});
