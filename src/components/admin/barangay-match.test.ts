import { describe, expect, it } from "vitest";
import { toSearchName } from "@/lib/search-name";
import { matchBarangays } from "./barangay-match";

const row = (id: string, name: string, city: string) => ({ id, name, search: toSearchName(`${name} ${city}`) });
const LIST = [
  row("1", "Lipata", "Surigao City"),
  row("2", "Osmeña", "Dapa"),
  row("3", "San Isidro", "Claver"),
  row("4", "San Isidro", "Placer"),
  row("5", "San Juan", "Surigao City"),
  row("6", "Taft", "Surigao City"),
];

describe("matchBarangays", () => {
  it("shows the first rows when nothing is typed, and how many more there are", () => {
    expect(matchBarangays(LIST, "", null, 4)).toEqual({ shown: LIST.slice(0, 4), more: 2 });
  });
  it("matches accent- and case-insensitively", () => {
    expect(matchBarangays(LIST, "OSMEÑA", null).shown.map((b) => b.id)).toEqual(["2"]);
  });
  it("needs every word, in name or city", () => {
    expect(matchBarangays(LIST, "san isidro", null).shown.map((b) => b.id)).toEqual(["3", "4"]);
    expect(matchBarangays(LIST, "san isidro  claver", null).shown.map((b) => b.id)).toEqual(["3"]);
    expect(matchBarangays(LIST, "surigao", null).shown.map((b) => b.id)).toEqual(["1", "5", "6"]);
  });
  it("puts barangays named like the search before those in a town of that name", () => {
    const list = [row("t1", "Alegria", "Dapa"), row("t2", "Bagumbayan", "San Isidro"), row("n1", "San Isidro", "Claver")];
    expect(matchBarangays(list, "san isidro", null).shown.map((b) => b.id)).toEqual(["n1", "t2"]);
  });
  it("returns nothing for no match", () => {
    expect(matchBarangays(LIST, "zzz", null)).toEqual({ shown: [], more: 0 });
  });
  it("keeps the picked barangay visible even when the rows are full", () => {
    const { shown, more } = matchBarangays(LIST, "", "6", 3);
    expect(shown.map((b) => b.id)).toEqual(["6", "1", "2"]);
    expect(more).toBe(3);
  });
  it("keeps the picked barangay visible when the search no longer matches it", () => {
    expect(matchBarangays(LIST, "dapa", "1").shown.map((b) => b.id)).toEqual(["1", "2"]);
  });
});
