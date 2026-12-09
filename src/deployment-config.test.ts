import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Pins the deployment settings agreed for SkillsPinas (story #7), so a change to
// them shows up as a failing test in review instead of a silent move.
function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
}

describe("deployment config", () => {
  it("runs Vercel functions in Singapore only, close to Philippine users", () => {
    expect(readJson("vercel.json").regions).toEqual(["sin1"]);
  });

  it("pins Node.js to major 24 so Vercel can't pick a newer major", () => {
    const pkg = readJson("package.json") as { engines?: { node?: string } };
    expect(pkg.engines?.node).toBe("24.x");
  });

  it("keeps the lockfile's root engines in step with package.json", () => {
    // npm ci doesn't compare these, and the lockfile root is sometimes edited by
    // hand on Windows (npm drops other platforms' optional packages otherwise).
    const pkg = readJson("package.json") as { engines?: unknown };
    const lock = readJson("package-lock.json") as {
      packages?: Record<string, { engines?: unknown }>;
    };
    expect(lock.packages?.[""]?.engines).toEqual(pkg.engines);
  });
});
