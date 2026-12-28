import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { toSearchName } from "@/lib/search-name";
import { BARANGAY_STATUSES, type BarangayStatus } from "@/lib/barangay-status";

// The admin barangay list (story 1.6). The database decides who may read it
// (public.admin_list_barangays raises 42501 unless app.is_admin()); this service
// checks the answer's shape and turns errors into results the page can show.

/** Rows per page: fixed in public.admin_list_barangays. */
export const BARANGAY_PAGE_SIZE = 50;
const MAX_PAGE = 100_000;

/** `?page=` from the URL: a whole number from 1, anything else means page 1. */
const pageParam = z.coerce.number().int().min(1).max(MAX_PAGE).catch(1);

export function pageFromParam(value: string | string[] | undefined): number {
  const first = Array.isArray(value) ? value[0] : value;
  // Only plain digits: Number() would also read "1e3" and "0x10".
  return first !== undefined && /^\s*\d+\s*$/.test(first) ? pageParam.parse(first) : 1;
}

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** Longest search the list accepts (public.admin_list_barangays refuses more). */
export const SEARCH_MAX = 100;
const psgcCode = z.string().regex(/^\d{10}$/);
const searchText = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1).max(SEARCH_MAX))
  // Only accents or marks fold to nothing: no search at all, not a filter that matches everything.
  .refine((s) => toSearchName(s) !== "");

export type { BarangayStatus };
const barangayStatus = z.enum(BARANGAY_STATUSES);

/** The filters as they are in the URL: `?q=&province=<PSGC>&city=<PSGC>&status=`. */
export type BarangayFilters = { q?: string; province?: string; city?: string; status?: BarangayStatus };

/** Reads the filters from the URL. A bad value is dropped quietly, never an error. */
export function filtersFromParams(params: { q?: Param; province?: Param; city?: Param; status?: Param }): BarangayFilters {
  const q = searchText.safeParse(first(params.q));
  const province = psgcCode.safeParse(first(params.province));
  const city = psgcCode.safeParse(first(params.city));
  const status = barangayStatus.safeParse(first(params.status));
  return {
    ...(q.success && { q: q.data }),
    ...(province.success && { province: province.data }),
    ...(city.success && { city: city.data }),
    ...(status.success && { status: status.data }),
  };
}

export type PlaceOption = { code: string; name: string };
export type CityOption = PlaceOption & { provinceCode: string };
export type PlaceOptions = { provinces: PlaceOption[]; cities: CityOption[] };

/**
 * Checks the filters against the real places: an unknown province or city is dropped,
 * a city outside the chosen province is dropped, and a city without a province gets
 * its province filled in (so the dropdowns always show what the list shows).
 */
export function resolveFilters(filters: BarangayFilters, places: PlaceOptions): BarangayFilters {
  const province = places.provinces.some((p) => p.code === filters.province) ? filters.province : undefined;
  const city = places.cities.find((c) => c.code === filters.city);
  const keepCity = city !== undefined && (province === undefined || city.provinceCode === province);
  return {
    ...(filters.q !== undefined && { q: filters.q }),
    ...(filters.status !== undefined && { status: filters.status }),
    ...((keepCity ? city.provinceCode : province) !== undefined && { province: keepCity ? city.provinceCode : province }),
    ...(keepCity && { city: city.code }),
  };
}

export const isFiltered = (f: BarangayFilters) =>
  f.q !== undefined || f.province !== undefined || f.city !== undefined || f.status !== undefined;

/** The URL query for these filters and page (empty values and page 1 left out). */
export function listQuery(filters: BarangayFilters, page = 1): Record<string, string> {
  return {
    ...(filters.q !== undefined && { q: filters.q }),
    ...(filters.province !== undefined && { province: filters.province }),
    ...(filters.city !== undefined && { city: filters.city }),
    ...(filters.status !== undefined && { status: filters.status }),
    ...(page > 1 && { page: String(page) }),
  };
}

const provinceRows = z.array(z.object({ id: z.uuid(), psgc_code: psgcCode, name: z.string().min(1) }));
const cityRows = z.array(z.object({ psgc_code: psgcCode, name: z.string().min(1) }));
const cityProvince = z.object({ province_id: z.uuid() }).nullable();

type SourceAnswer = { data: unknown; error: { code?: string } | null };

/** Where the dropdowns' places come from: Supabase in the app, a fake in tests. */
export interface PlacesSource {
  provinces(): Promise<SourceAnswer>;
  /** One province's cities and municipalities (a province has far fewer than the 1000-row limit). */
  cities(provinceId: string): Promise<SourceAnswer>;
  /** The province of one city, for a bookmarked `?city=` without its province. */
  cityProvince(cityCode: string): Promise<SourceAnswer>;
}

export function supabasePlaces(db: Db): PlacesSource {
  return {
    provinces: async () => db.from("provinces").select("id, psgc_code, name"),
    cities: async (provinceId) => db.from("cities").select("psgc_code, name").eq("province_id", provinceId),
    cityProvince: async (cityCode) => db.from("cities").select("province_id").eq("psgc_code", cityCode).maybeSingle(),
  };
}

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const sortByName = <T extends { name: string }>(xs: T[]) => [...xs].sort((a, b) => byName.compare(a.name, b.name));

/**
 * Provinces, and the cities of the province the filters point at (from `province`,
 * or from `city` alone), for the filter dropdowns, sorted by name. Only one
 * province's cities are read: all of them would pass Supabase's 1000-row limit once
 * more provinces are loaded. Null if they can't be read.
 */
export async function placeOptions(source: PlacesSource, wanted: BarangayFilters = {}): Promise<PlaceOptions | null> {
  const provinces = await read("provinces", () => source.provinces(), provinceRows);
  if (!provinces.ok) return null;

  let province = provinces.data.find((p) => p.psgc_code === wanted.province);
  if (province === undefined && wanted.city !== undefined) {
    const cityCode = wanted.city;
    const city = await read("city", () => source.cityProvince(cityCode), cityProvince);
    if (!city.ok) return null;
    province = provinces.data.find((p) => p.id === city.data?.province_id);
  }
  let cities: CityOption[] = [];
  if (province !== undefined) {
    const { id, psgc_code: provinceCode } = province;
    const rows = await read("cities", () => source.cities(id), cityRows);
    if (!rows.ok) return null;
    cities = rows.data.map((c) => ({ code: c.psgc_code, name: c.name, provinceCode }));
  }

  return {
    provinces: sortByName(provinces.data.map((p) => ({ code: p.psgc_code, name: p.name }))),
    cities: sortByName(cities),
  };
}

/** One places query, checked against its shape; logs the step and code only. */
async function read<T>(step: string, run: () => Promise<SourceAnswer>, shape: z.ZodType<T>): Promise<{ ok: true; data: T } | { ok: false }> {
  let answer: SourceAnswer;
  try {
    answer = await run();
  } catch {
    console.error("admin barangays: places failed", { step, code: "network" });
    return { ok: false };
  }
  const parsed = shape.safeParse(answer.data);
  if (answer.error || !parsed.success) {
    console.error("admin barangays: places failed", { step, code: answer.error?.code ?? "unexpected-shape" });
    return { ok: false };
  }
  return { ok: true, data: parsed.data };
}

export type BarangayListRow = {
  id: string;
  name: string;
  city: string;
  province: string;
  isTest: boolean;
  status: BarangayStatus;
};

export type BarangayListResult =
  | { kind: "ok"; rows: BarangayListRow[]; page: number; pageCount: number; total: number; from: number; to: number }
  | { kind: "empty" }
  /** Filters that match nothing; `total` is the unfiltered count, for "clear the filters to see all". */
  | { kind: "no-match"; total: number }
  | { kind: "past-end" }
  | { kind: "failed" };

/** Where the list comes from: Supabase in the app, a fake in tests. */
export interface AdminBarangaysSource {
  list(args: {
    page: number;
    provinceCode?: string;
    cityCode?: string;
    search?: string;
    status?: BarangayStatus;
  }): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

export function supabaseAdminBarangays(db: Db): AdminBarangaysSource {
  return {
    list: async ({ page, provinceCode, cityCode, search, status }) =>
      db.rpc("admin_list_barangays", {
        p_page: page,
        ...(provinceCode !== undefined && { p_province_code: provinceCode }),
        ...(cityCode !== undefined && { p_city_code: cityCode }),
        ...(search !== undefined && { p_search: search }),
        ...(status !== undefined && { p_status: status }),
      }),
  };
}

const rows = z.array(
  z.object({
    barangay_id: z.uuid(),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    province_name: z.string().min(1),
    is_test: z.boolean(),
    status: barangayStatus,
    total_count: z.number().int().nonnegative(),
  }),
);

export async function listBarangaysForAdmin(
  source: AdminBarangaysSource,
  page: number,
  filters: BarangayFilters = {},
): Promise<BarangayListResult> {
  // Folded like barangays.search_name and cities.search_name, so "osmena" finds "Osmeña";
  // the SQL splits it into words (each must match the barangay or its city) and escapes % _ \.
  const search = filters.q === undefined ? "" : toSearchName(filters.q);
  const args = {
    page,
    ...(filters.province !== undefined && { provinceCode: filters.province }),
    ...(filters.city !== undefined && { cityCode: filters.city }),
    ...(search !== "" && { search }),
    ...(filters.status !== undefined && { status: filters.status }),
  };
  const parsed = await fetchRows(source, args);
  if (parsed === null) return { kind: "failed" };
  if (parsed.length === 0) {
    if (page > 1) return { kind: "past-end" };
    if (!isFiltered(filters)) return { kind: "empty" };
    // One extra, unfiltered call, only when nothing matches: "clear the filters to see all {total}".
    const all = await fetchRows(source, { page: 1 });
    return all === null ? { kind: "failed" } : { kind: "no-match", total: all[0]?.total_count ?? 0 };
  }

  const total = parsed[0].total_count;
  const from = (page - 1) * BARANGAY_PAGE_SIZE + 1;
  return {
    kind: "ok",
    rows: parsed.map((r) => ({ id: r.barangay_id, name: r.barangay_name, city: r.city_name, province: r.province_name, isTest: r.is_test, status: r.status })),
    page,
    pageCount: Math.max(1, Math.ceil(total / BARANGAY_PAGE_SIZE)),
    total,
    from,
    to: from + parsed.length - 1,
  };
}

async function fetchRows(source: AdminBarangaysSource, args: Parameters<AdminBarangaysSource["list"]>[0]) {
  let answer: Awaited<ReturnType<AdminBarangaysSource["list"]>>;
  try {
    answer = await source.list(args);
  } catch {
    console.error("admin barangays: list failed", { code: "network" });
    return null;
  }
  if (answer.error) {
    // The code only: messages can echo input, and nothing personal belongs in logs.
    console.error("admin barangays: list failed", { code: answer.error.code ?? "unknown" });
    // 42501 (not an admin in the database) too: requireRole() already let this person in,
    // so a refusal here means a setup problem, not a visitor to turn away.
    return null;
  }
  const parsed = rows.safeParse(answer.data);
  if (!parsed.success) {
    console.error("admin barangays: list failed", { code: "unexpected-shape" });
    return null;
  }
  return parsed.data;
}
