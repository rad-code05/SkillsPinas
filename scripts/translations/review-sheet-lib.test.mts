import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSheet, flatten, SECTIONS, toMarkdown, type Messages } from "./review-sheet-lib.mts";

const sections = [
  { title: "Login", prefixes: ["Login"] },
  { title: "Login set-up", prefixes: ["Login.setup"] },
];

describe("flatten", () => {
  it("gives dotted keys in file order", () => {
    expect(flatten({ a: "1", b: { c: "2", d: { e: "3" } } })).toEqual([
      ["a", "1"],
      ["b.c", "2"],
      ["b.d.e", "3"],
    ]);
  });
});

describe("buildSheet", () => {
  const en = { Login: { title: "Sign in", setup: { title: "Set up" }, setupX: "x" } };
  const tl = { Login: { title: "Mag-sign in", setup: { title: "I-set up" }, setupX: "x" } };

  it("puts each key in the section with the longest matching prefix", () => {
    const [login, setup] = buildSheet(en, tl, tl, sections);
    expect(login.rows.map((r) => r.key)).toEqual(["Login.title", "Login.setupX"]);
    expect(setup.rows).toEqual([{ key: "Login.setup.title", en: "Set up", tl: "I-set up", ceb: "I-set up" }]);
  });

  it("fails on a key that no section takes", () => {
    expect(() => buildSheet({ Other: "a" }, { Other: "b" }, { Other: "c" }, sections)).toThrow("no section for Other");
  });

  it("fails when a language lacks a key or has an extra one", () => {
    const short: Messages = { Login: { title: "Mag-sign in" } };
    expect(() => buildSheet(en, short, tl, sections)).toThrow("tl lacks Login.setup.title");
    expect(() => buildSheet(short, tl, tl, sections)).toThrow("ceb has Login.setupX, which en lacks");
  });
});

describe("toMarkdown", () => {
  it("escapes pipes and line breaks and marks texts that are the same in all three", () => {
    const md = toMarkdown([{ title: "A", rows: [{ key: "k", en: "a|b\nc", tl: "a|b\nc", ceb: "a|b\nc" }] }]);
    expect(md).toContain("| `k` **same** | a\\|b<br>c | a\\|b<br>c | a\\|b<br>c |  |");
    expect(md).toContain("## A");
  });

  it("marks a text with a non-breaking hyphen in any language", () => {
    const md = toMarkdown([{ title: "A", rows: [{ key: "k", en: "sign-in", tl: "sign\u2011in", ceb: "sign-in" }] }]);
    expect(md).toContain("| `k` **nb-hyphen** |");
  });
});

describe("the real message files", () => {
  it("place every key on a screen", () => {
    const read = (l: string) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8")) as Messages;
    const grouped = buildSheet(read("en"), read("tl"), read("ceb"), SECTIONS);
    expect(grouped.every((g) => g.rows.length > 0)).toBe(true);
  });

  it("match the committed sheet (after changing a text, run npm run translations:sheet)", () => {
    const read = (l: string) => JSON.parse(readFileSync(`messages/${l}.json`, "utf8")) as Messages;
    const committed = readFileSync("docs/translations/review-sheet.md", "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(toMarkdown(buildSheet(read("en"), read("tl"), read("ceb"))));
  });
});
