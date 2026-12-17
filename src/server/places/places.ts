import { toSearchName } from "@/lib/search-name";

// Places come from the PSA PSGC publication (docs/data/places.md). Read-only.

export type CityKind = "city" | "municipality";

export interface Province {
  id: string;
  psgcCode: string;
  name: string;
}

export interface City {
  id: string;
  psgcCode: string;
  name: string;
  kind: CityKind;
  provinceId: string;
}

export interface Barangay {
  id: string;
  psgcCode: string;
  name: string;
  cityId: string;
}

export interface BarangayFilter {
  provinceId?: string;
  cityId?: string;
  /** Free text from the user; matched without regard to case or accents. */
  search?: string;
}

/** Where places are read from. Supabase in the app (story 1.6), a fake in tests. */
export interface PlacesSource {
  provinces(): Promise<Province[]>;
  cities(provinceId: string): Promise<City[]>;
  /**
   * `searchName` is normalized (toSearchName) and has no LIKE wildcards (% _ \);
   * match it as a plain substring of `search_name`, never inside a PostgREST
   * `.or()` filter string. Order by name before applying `limit`, so a capped
   * list is always the first names, not whatever order the database picks.
   */
  barangays(query: { provinceId?: string; cityId?: string; searchName?: string; limit: number }): Promise<Barangay[]>;
}

/** Thrown for input the service refuses; callers turn it into a translated message. */
export class PlacesInputError extends Error {
  constructor(readonly field: "provinceId" | "cityId" | "search") {
    super(`Invalid ${field}`);
    this.name = "PlacesInputError";
  }
}

/** Most barangays one call returns; whole-country lists will need paging. */
export const BARANGAY_LIMIT = 500;
export const SEARCH_MAX_LENGTH = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Numeric so "Barangay 2" comes before "Barangay 10"; base so accents don't split the order.
const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => byName.compare(a.name, b.name));
}

function checkId(value: string | undefined, field: "provinceId" | "cityId"): void {
  if (value !== undefined && !UUID.test(value)) throw new PlacesInputError(field);
}

export function createPlacesService(source: PlacesSource) {
  return {
    async listProvinces(): Promise<Province[]> {
      return sortByName(await source.provinces());
    },

    async listCities(provinceId: string): Promise<City[]> {
      checkId(provinceId, "provinceId");
      return sortByName(await source.cities(provinceId));
    },

    async listBarangays(filter: BarangayFilter = {}): Promise<Barangay[]> {
      checkId(filter.provinceId, "provinceId");
      checkId(filter.cityId, "cityId");
      if (filter.search !== undefined && filter.search.length > SEARCH_MAX_LENGTH) {
        throw new PlacesInputError("search");
      }
      // No place name has % _ or \, and in a LIKE pattern they would match everything.
      const searchName = filter.search === undefined ? "" : toSearchName(filter.search.replace(/[%_\\]/g, " "));
      const barangays = await source.barangays({
        provinceId: filter.provinceId,
        cityId: filter.cityId,
        searchName: searchName === "" ? undefined : searchName,
        limit: BARANGAY_LIMIT,
      });
      return sortByName(barangays);
    },
  };
}

export type PlacesService = ReturnType<typeof createPlacesService>;
