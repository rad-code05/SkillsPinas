// `npm run changes:fold`: moves every changes/<branch>.md into CHANGELOG.md and
// docs/decisions.md (newest merged first), then deletes the fragments. Run it on a
// branch from main at the end of a phase, and open the result as a docs PR.
// `--check` only parses the fragments (no writes), for a quick test.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fold, parseFragment } from "./fold-lib.mts";

const DIR = "changes";
const check = process.argv.includes("--check");

/** When the file first reached git history (seconds); not yet committed counts as newest. */
function addedAt(path: string): number {
  const out = execFileSync("git", ["log", "--diff-filter=A", "--format=%ct", "-1", "--", path], { encoding: "utf8" }).trim();
  return out ? Number(out) : Number.MAX_SAFE_INTEGER;
}

const names = readdirSync(DIR).filter((n) => n.endsWith(".md") && n !== "README.md");
const fragments = names
  .map((name) => ({ fragment: parseFragment(name, readFileSync(join(DIR, name), "utf8")), at: addedAt(join(DIR, name)) }))
  .sort((a, b) => b.at - a.at)
  .map((x) => x.fragment);

if (check) {
  console.log(`${fragments.length} fragment(s) OK: ${fragments.map((f) => f.name).join(", ") || "none"}`);
} else if (fragments.length === 0) {
  console.log("Nothing to fold.");
} else {
  const out = fold(fragments, readFileSync("CHANGELOG.md", "utf8"), readFileSync("docs/decisions.md", "utf8"));
  writeFileSync("CHANGELOG.md", out.changelog);
  writeFileSync("docs/decisions.md", out.decisions);
  for (const f of fragments) rmSync(join(DIR, f.name));
  console.log(`Folded ${fragments.length} fragment(s) into CHANGELOG.md and docs/decisions.md.`);
}
