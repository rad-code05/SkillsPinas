import { describe, expect, it, vi } from "vitest";
import {
  BARANGAY_PAGE_SIZE,
  filtersFromParams,
  isFiltered,
  listBarangaysForAdmin,
  listQuery,
  pageFromParam,
  placeOptions,
  resolveFilters,
  type AdminBarangaysSource,
  type PlaceOptions,
  type PlacesSource,
} from "./barangays";

const row = (n: number, total = 335) => ({
  barangay_id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  barangay_name: `Barangay ${n}`,
  city_name: "City of Surigao",
  province_name: "Surigao del Norte",
  is_test: false,
  status: "not_invited",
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
        { id: row(1).barangay_id, name: "Barangay 1", city: "City of Surigao", province: "Surigao del Norte", isTest: false, status: "not_invited" },
        { id: row(2).barangay_id, name: "Barangay 2", city: "City of Surigao", province: "Surigao del Norte", isTest: false, status: "not_invited" },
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
    expect(filtersFromParams({ status: "awaiting_check" })).toEqual({ status: "awaiting_check" });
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
    expect(listQuery({ status: "returned" })).toEqual({ status: "returned" });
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

describe("barangay status (slice 2.3.0)", () => {
  it("drops an unknown status quietly", () => {
    for (const status of ["live", "AWAITING_CHECK", "", ["x", "returned"]]) {
      expect(filtersFromParams({ status })).toEqual({});
    }
    expect(filtersFromParams({ status: ["invited", "x"] })).toEqual({ status: "invited" });
  });

  it("keeps the status through resolveFilters and counts it as a filter", () => {
    expect(resolveFilters({ status: "activated", province: "9999999999" }, { provinces: [], cities: [] })).toEqual({ status: "activated" });
    expect(isFiltered({ status: "invited" })).toBe(true);
    expect(isFiltered({})).toBe(false);
  });

  it("passes the status to the database and carries it to the row", async () => {
    const src = source({ data: [{ ...row(1, 1), status: "awaiting_check" }], error: null });
    const result = await listBarangaysForAdmin(src, 1, { status: "awaiting_check" });
    expect(src.list).toHaveBeenCalledWith({ page: 1, status: "awaiting_check" });
    expect(result.kind === "ok" && result.rows[0].status).toBe("awaiting_check");
  });

  it("a status filter that matches nothing is a no-match, with the unfiltered total", async () => {
    const list = vi
      .fn<AdminBarangaysSource["list"]>()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [row(1)], error: null });
    expect(await listBarangaysForAdmin({ list }, 1, { status: "returned" })).toEqual({ kind: "no-match", total: 335 });
    expect(list).toHaveBeenLastCalledWith({ page: 1 });
  });

  it("passes a several-word search folded, as one string (the database splits the words)", async () => {
    const src = source({ data: [row(1, 1)], error: null });
    await listBarangaysForAdmin(src, 1, { q: "San  Isidro   CLAVER" });
    expect(src.list).toHaveBeenCalledWith({ page: 1, search: "san isidro claver" });
  });

  it("refuses a row with an unknown status (the database and the app disagree)", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await listBarangaysForAdmin(source({ data: [{ ...row(1, 1), status: "live" }], error: null }), 1)).toEqual({
      kind: "failed",
    });
  });
});

describe("listBarangaysForAdmin and test places", () => {
  it("carries is_test through to the row", async () => {
    const result = await listBarangaysForAdmin(source({ data: [{ ...row(1, 1), is_test: true }], error: null }), 1);
    expect(result.kind === "ok" && result.rows[0].isTest).toBe(true);
  });

  it("refuses rows without is_test (an older database function)", async () => {
    const old: Partial<ReturnType<typeof row>> = row(1, 1);
    delete old.is_test;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await listBarangaysForAdmin(source({ data: [old], error: null }), 1)).toEqual({ kind: "failed" });
  });
});

describe("placeOptions", () => {
  const SDN_ID = "00000000-0000-4000-8000-000000000001";
  const OTHER_ID = "00000000-0000-4000-8000-000000000002";
  const BUK = "1001300000";
  const BUK_ID = "00000000-0000-4000-8000-000000000003";
  const ok = (data: unknown) => ({ data, error: null });
  const PROVINCES = [
    { id: SDN_ID, psgc_code: SDN, name: "Surigao del Norte" },
    { id: BUK_ID, psgc_code: BUK, name: "Bukidnon" },
    { id: OTHER_ID, psgc_code: OTHER, name: "Ilocos Norte" },
  ];
  const SDN_CITIES = [
    { psgc_code: SURIGAO, name: "City of Surigao" },
    { psgc_code: "1606710000", name: "Barangay 10 Town" },
    { psgc_code: "1606702000", name: "Barangay 2 Town" },
    { psgc_code: DAPA, name: "Dapa" },
  ];

  function places(overrides: Partial<Record<keyof PlacesSource, () => Promise<unknown>>> = {}) {
    const src = {
      provinces: vi.fn(overrides.provinces ?? (async () => ok(PROVINCES))),
      cities: vi.fn(overrides.cities ?? (async (id: string) => ok(id === SDN_ID ? SDN_CITIES : []))),
      cityProvince: vi.fn(overrides.cityProvince ?? (async (code: string) => ok(code === DAPA ? { province_id: SDN_ID } : null))),
    };
    return src as typeof src & PlacesSource;
  }

  it("sorts provinces and cities by name, numbers in number order", async () => {
    const result = await placeOptions(places(), { province: SDN });
    expect(result?.provinces.map((p) => p.name)).toEqual(["Bukidnon", "Ilocos Norte", "Surigao del Norte"]);
    expect(result?.cities.map((c) => c.name)).toEqual(["Barangay 2 Town", "Barangay 10 Town", "City of Surigao", "Dapa"]);
    expect(result?.cities.every((c) => c.provinceCode === SDN)).toBe(true);
  });

  it("reads the cities of the chosen province only", async () => {
    const src = places();
    await placeOptions(src, { province: SDN });
    expect(src.cities).toHaveBeenCalledTimes(1);
    expect(src.cities).toHaveBeenCalledWith(SDN_ID);
    expect(src.cityProvince).not.toHaveBeenCalled();
  });

  it("reads no cities with no province chosen", async () => {
    const src = places();
    expect(await placeOptions(src)).toMatchObject({ cities: [] });
    expect(src.cities).not.toHaveBeenCalled();
  });

  it("reads no cities for an unknown province (the filter is dropped later)", async () => {
    const src = places();
    const result = await placeOptions(src, { province: "9999999999" });
    expect(result?.cities).toEqual([]);
    expect(src.cities).not.toHaveBeenCalled();
    expect(result && resolveFilters({ province: "9999999999" }, result)).toEqual({});
  });

  it("finds the province of a city given alone, so the filter keeps both", async () => {
    const src = places();
    const result = await placeOptions(src, { city: DAPA });
    expect(src.cityProvince).toHaveBeenCalledWith(DAPA);
    expect(src.cities).toHaveBeenCalledWith(SDN_ID);
    expect(result && resolveFilters({ city: DAPA }, result)).toEqual({ province: SDN, city: DAPA });
  });

  it("drops an unknown city given alone", async () => {
    const result = await placeOptions(places(), { city: "8888888888" });
    expect(result && resolveFilters({ city: "8888888888" }, result)).toEqual({});
  });

  it.each([
    ["provinces", { provinces: async () => ({ data: null, error: { code: "PGRST000" } }) }, { province: SDN }],
    ["provinces' shape", { provinces: async () => ok([{ id: "x", psgc_code: SDN, name: "S" }]) }, { province: SDN }],
    ["cities", { cities: async () => ({ data: null, error: { code: "57014" } }) }, { province: SDN }],
    ["a thrown cities call", { cities: async () => Promise.reject(new TypeError("fetch failed")) }, { province: SDN }],
    ["a city's province", { cityProvince: async () => ({ data: null, error: { code: "PGRST000" } }) }, { city: DAPA }],
  ])("returns null when %s can't be read, and logs the code only", async (_, overrides, wanted) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await placeOptions(places(overrides), wanted)).toBeNull();
    expect(errors).toHaveBeenCalledWith("admin barangays: places failed", expect.objectContaining({ step: expect.any(String), code: expect.any(String) }));
    expect(JSON.stringify(errors.mock.calls)).not.toContain("fetch failed");
    errors.mockRestore();
  });
});
