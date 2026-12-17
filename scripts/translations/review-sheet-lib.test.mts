import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSheet, cell, flatten, readMessages, SECTIONS, toMarkdown, type Messages } from "./review-sheet-lib.mts";

const read = (lang: "en" | "tl" | "ceb") => readMessages(lang, (p) => readFileSync(p, "utf8"));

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

  it("refuses values that are not texts or groups, and odd key characters", () => {
    expect(() => flatten({ a: null } as unknown as Messages)).toThrow("key a: not a text or a group");
    expect(() => flatten({ a: ["x"] } as unknown as Messages)).toThrow("key a: not a text or a group");
    expect(() => flatten({ "a|b": "x" })).toThrow("key a|b: use letters");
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

  it("fails when a prefix is in two sections", () => {
    const twice = [...sections, { title: "Again", prefixes: ["Login"] }];
    expect(() => buildSheet(en, tl, tl, twice)).toThrow("prefix Login is in two sections");
  });

  it("fails when a language lacks a key or has an extra one", () => {
    const short: Messages = { Login: { title: "Mag-sign in" } };
    expect(() => buildSheet(en, short, tl, sections)).toThrow("tl lacks Login.setup.title");
    expect(() => buildSheet(short, tl, tl, sections)).toThrow("ceb has Login.setupX, which en lacks");
  });
});

describe("toMarkdown", () => {
  it("shows HTML and Markdown characters as typed", () => {
    expect(cell("<b>x</b> & a|b\nc")).toBe("&lt;b&gt;x&lt;/b&gt; &amp; a\\|b<br>c");
    expect(cell("_a_ *b* `c` [d]")).toBe("\\_a\\_ \\*b\\* \\`c\\` \\[d\\]");
  });

  it("marks texts that are the same in all three, or in one language and English", () => {
    const row = (tl: string, ceb: string) => toMarkdown([{ title: "A", rows: [{ key: "k", en: "x", tl, ceb }] }]);
    expect(row("x", "x")).toContain("| `k` **same** | x | x | x |  |");
    expect(row("x", "y")).toContain("| `k` **tl = en** |");
    expect(row("y", "x")).toContain("| `k` **ceb = en** |");
    expect(row("y", "z")).toContain("| `k` | x | y | z |  |");
  });

  it("marks a text with a non-breaking hyphen in any language", () => {
    const md = toMarkdown([{ title: "A", rows: [{ key: "k", en: "sign-in", tl: "sign\u2011in", ceb: "sign-in" }] }]);
    expect(md).toContain("**nb-hyphen** |");
  });
});

describe("the real message files", () => {
  it("place every key on a screen", () => {
    const grouped = buildSheet(read("en"), read("tl"), read("ceb"), SECTIONS);
    expect(grouped.every((g) => g.rows.length > 0)).toBe(true);
  });

  it("match the committed sheet (after changing a text, run npm run translations:sheet)", () => {
    const committed = readFileSync("docs/translations/review-sheet.md", "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(toMarkdown(buildSheet(read("en"), read("tl"), read("ceb"))));
  });
});
