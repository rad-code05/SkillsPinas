// `npm run translations:sheet`: writes docs/translations/review-sheet.md from
// messages/en.json, tl.json and ceb.json. Fails if a key has no screen in SECTIONS
// or a language lacks a key. A unit test fails while the file is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { buildSheet, readMessages, toMarkdown } from "./review-sheet-lib.mts";

const OUT = "docs/translations/review-sheet.md";
const read = (lang: "en" | "tl" | "ceb") => readMessages(lang, (p) => readFileSync(p, "utf8"));

writeFileSync(OUT, toMarkdown(buildSheet(read("en"), read("tl"), read("ceb"))));
console.log(`Wrote ${OUT}.`);
