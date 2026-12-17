import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toSearchName } from "@/lib/search-name";
import {
  BARANGAY_LIMIT,
  createPlacesService,
  PlacesInputError,
  SEARCH_MAX_LENGTH,
  type Barangay,
  type City,
  type PlacesSource,
  type Province,
} from "./places";

// A small slice of real PSGC names (as of 30 September 2026), unsorted on purpose.
const SDN = "00000000-0000-4000-8000-000000000001";
const OTHER_PROVINCE = "00000000-0000-4000-8000-000000000002";
const DAPA = "00000000-0000-4000-8000-000000000011";
const SURIGAO = "00000000-0000-4000-8000-000000000012";
const ELSEWHERE = "00000000-0000-4000-8000-000000000013";

const provinces: Province[] = [
  { id: OTHER_PROVINCE, psgcCode: "1600200000", name: "Agusan del Norte" },
  { id: SDN, psgcCode: "1606700000", name: "Surigao del Norte" },
];
const cities: City[] = [
  { id: SURIGAO, psgcCode: "1606724000", name: "City of Surigao", kind: "city", provinceId: SDN },
  { id: DAPA, psgcCode: "1606707000", name: "Dapa", kind: "municipality", provinceId: SDN },
  { id: ELSEWHERE, psgcCode: "1600201000", name: "Buenavista", kind: "municipality", provinceId: OTHER_PROVINCE },
];
const barangays: Barangay[] = [
  { id: "b10", psgcCode: "1606707014", name: "Barangay 10", cityId: DAPA },
  { id: "b2", psgcCode: "1606707017", name: "Barangay 2", cityId: DAPA },
  { id: "osm", psgcCode: "1606707013", name: "Osmeña", cityId: DAPA },
  { id: "taft", psgcCode: "1606724048", name: "Taft", cityId: SURIGAO },
  { id: "far", psgcCode: "1600201001", name: "Osmeña", cityId: ELSEWHERE },
];

type BarangayQuery = Parameters<PlacesSource["barangays"]>[0];

/** In-memory source with the same contract as the Supabase one. */
function fakeSource(): PlacesSource & { lastQuery?: BarangayQuery } {
  const source: PlacesSource & { lastQuery?: BarangayQuery } = {
    async provinces() {
      return provinces;
    },
    async cities(provinceId) {
      return cities.filter((c) => c.provinceId === provinceId);
    },
    async barangays(query) {
      source.lastQuery = query;
      const provinceOf = (b: Barangay) => cities.find((c) => c.id === b.cityId)?.provinceId;
      return barangays
        .filter((b) => query.cityId === undefined || b.cityId === query.cityId)
        .filter((b) => query.provinceId === undefined || provinceOf(b) === query.provinceId)
        .filter((b) => query.searchName === undefined || toSearchName(b.name).includes(query.searchName))
        .slice(0, query.limit);
    },
  };
  return source;
}

describe("toSearchName", () => {
  it("drops accents and case, like barangays.search_name", () => {
    expect(toSearchName("Osmeña")).toBe("osmena");
    expect(toSearchName("Santo Niño")).toBe("santo nino");
    expect(toSearchName("ÁÉÍÓÚ Ñ")).toBe("aeiou n");
  });

  it("trims and collapses spaces", () => {
    expect(toSearchName("  santo   NIÑO ")).toBe("santo nino");
  });

  // The database builds search_name with translate(name, FROM, TO); keep both rules in step.
  it("agrees with every letter pair in the database's translate() lists", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const file = readdirSync(dir).find((name) => name.endsWith("_places_schema.sql"));
    const sql = readFileSync(join(dir, file ?? "missing"), "utf8");
    const match = sql.match(/translate\(name,\s*'([^']+)',\s*'([^']+)'\)/);
    expect(match).not.toBeNull();
    const [from, to] = [Array.from(match![1]), Array.from(match![2])];
    expect(from).toHaveLength(to.length);
    from.forEach((letter, i) => expect(toSearchName(letter)).toBe(to[i].toLowerCase()));
  });
});

describe("places service", () => {
  it("lists provinces by name", async () => {
    const names = (await createPlacesService(fakeSource()).listProvinces()).map((p) => p.name);
    expect(names).toEqual(["Agusan del Norte", "Surigao del Norte"]);
  });

  it("lists the cities and municipalities of one province, by name", async () => {
    const result = await createPlacesService(fakeSource()).listCities(SDN);
    expect(result.map((c) => [c.name, c.kind])).toEqual([
      ["City of Surigao", "city"],
      ["Dapa", "municipality"],
    ]);
  });

  it("filters barangays by city and sorts numbers naturally", async () => {
    const result = await createPlacesService(fakeSource()).listBarangays({ cityId: DAPA });
    expect(result.map((b) => b.name)).toEqual(["Barangay 2", "Barangay 10", "Osmeña"]);
  });

  it("filters barangays by province", async () => {
    const result = await createPlacesService(fakeSource()).listBarangays({ provinceId: SDN });
    expect(result.map((b) => b.id)).toEqual(["b2", "b10", "osm", "taft"]);
  });

  it("finds a barangay whatever the case or accents", async () => {
    const service = createPlacesService(fakeSource());
    for (const search of ["osmena", "OSMEÑA", "  Osm "]) {
      const result = await service.listBarangays({ provinceId: SDN, search });
      expect(result.map((b) => b.id)).toEqual(["osm"]);
    }
  });

  it("passes the normalized search text and the row cap to the source", async () => {
    const source = fakeSource();
    await createPlacesService(source).listBarangays({ cityId: DAPA, search: " Niño " });
    expect(source.lastQuery).toEqual({ provinceId: undefined, cityId: DAPA, searchName: "nino", limit: BARANGAY_LIMIT });
  });

  it("treats a blank search as no search", async () => {
    const source = fakeSource();
    const result = await createPlacesService(source).listBarangays({ cityId: DAPA, search: "   " });
    expect(source.lastQuery?.searchName).toBeUndefined();
    expect(result).toHaveLength(3);
  });

  it("refuses ids that are not UUIDs, before reaching the source", async () => {
    const source = fakeSource();
    const service = createPlacesService(source);
    await expect(service.listCities("1606700000")).rejects.toThrow(PlacesInputError);
    await expect(service.listBarangays({ cityId: "x' or 1=1" })).rejects.toMatchObject({ field: "cityId" });
    await expect(service.listBarangays({ provinceId: "" })).rejects.toMatchObject({ field: "provinceId" });
    expect(source.lastQuery).toBeUndefined();
  });

  it("drops LIKE wildcards, so % or _ can't match every barangay", async () => {
    const source = fakeSource();
    const service = createPlacesService(source);
    await service.listBarangays({ search: "%" });
    expect(source.lastQuery?.searchName).toBeUndefined();
    await service.listBarangays({ search: "osm_ña\\" });
    expect(source.lastQuery?.searchName).toBe("osm na");
  });

  it("refuses an over-long search", async () => {
    const service = createPlacesService(fakeSource());
    await expect(service.listBarangays({ search: "a".repeat(SEARCH_MAX_LENGTH + 1) })).rejects.toMatchObject({
      field: "search",
    });
  });
});
