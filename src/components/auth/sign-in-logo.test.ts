import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// LogoMark is about 4 KB of SVG: rendered by server pages only (the sign-in screens
// get it as their `logo` slot), so it never ships in the browser bundle (2.2.4 review).
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [],
  );
}

// Reads every source file: under a full parallel run on Windows it once took over
// Vitest's 5-second default (slice 2.2.3), so it gets more time.
const SCAN_MS = 20_000;

describe("LogoMark", () => {
  it("is imported by no client component", () => {
    const offenders = files("src").filter((file) => {
      const source = readFileSync(file, "utf8");
      return /^\s*["']use client["']/.test(source) && /from\s+["']@\/components\/brand\/LogoMark["']/.test(source);
    });
    expect(offenders).toEqual([]);
  }, SCAN_MS);

  it("reaches every sign-in screen through the server pages", () => {
    for (const page of [
      "src/app/[locale]/admin/login/page.tsx",
      "src/app/[locale]/admin/recover/page.tsx",
      "src/app/[locale]/join/page.tsx",
      "src/app/[locale]/sign-in/page.tsx",
    ]) {
      expect(readFileSync(page, "utf8")).toContain("logo={<SignInLogo />}");
    }
  });
});
