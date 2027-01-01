import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Local runs read the same settings as the app (Clerk dev keys, local Supabase).
// Values already in the environment win (CI sets them itself).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// The local Supabase stack's secret key (a well-known local value) for the e2e
// helpers that create throwaway accounts. Read once here: workers inherit it.
if (!process.env.SUPABASE_SECRET_KEY && /^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
  const status = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  process.env.SUPABASE_SECRET_KEY = status.SECRET_KEY;
}

// The admins' shared address for notices (`notify-admins.ts`): the fake outbox writes
// there. No e2e sends one between P.1.0 and P.3, which brings "New worker to verify".
process.env.ADMIN_NOTIFY_EMAIL ??= "admins@e2e.skillspinas.test";

// Set PORT to avoid testing a different app already running on 3000.
const PORT = Number(process.env.PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;

// Error tests that change local database grants: their own project, run last.
const DB_ERRORS = /db-errors[\\/].*\.spec\.ts/;

// Which projects run (decision 2026-12-21). E2E_SCOPE=pr (CI on pull requests and
// main pushes): desktop and the smallest phone, about 23 minutes. Unset or "full"
// (local runs, e2e-full.yml: nightly and by hand before a demo): every project.
const SCOPE = process.env.E2E_SCOPE || "full";
if (SCOPE !== "pr" && SCOPE !== "full") throw new Error(`E2E_SCOPE must be "pr" or "full", not "${SCOPE}"`);
const FULL = SCOPE === "full";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Locally at most 3 at once: more parallel sign-ins against the Clerk development
  // instance (one IP) time out at random (seen with 6 workers in slice 1.4.2).
  workers: process.env.CI ? 1 : 3,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // One folder per spec, one file per screen and project (baselines are Linux-only: no platform in the name).
  expect: { toHaveScreenshot: { pathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}" } },
  // updateSnapshots stays Playwright's "default": a missing baseline is written, its test
  // fails and is not retried (so a retry can't pass against it). CI uploads the new images.
  use: {
    baseURL,
    // In CI every attempt is traced and a failed one keeps its trace, so a flaky failure
    // that passes on retry still leaves the first attempt's trace to read (slice P.1.1;
    // "on-first-retry" recorded only the retry).
    trace: process.env.CI ? "retain-on-failure" : "on-first-retry",
  },
  projects: [
    // Gets a Clerk Testing Token once, before any browser test.
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["setup"],
      testIgnore: DB_ERRORS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "phone-360",
      dependencies: ["setup"],
      testIgnore: DB_ERRORS,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
    ...(FULL ? [{
      name: "phone-430",
      dependencies: ["setup"],
      testIgnore: DB_ERRORS,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 430, height: 932 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
      },
    }] : []),
    // Last, alone: these tests revoke grants in the local database (e2e/helpers/local-db.ts),
    // which would break any test running beside them. Skipped if an earlier project fails.
    {
      name: "db-errors",
      dependencies: ["desktop", "phone-360", ...(FULL ? ["phone-430"] : [])],
      testMatch: DB_ERRORS,
      fullyParallel: false,
      workers: 1, // two files changing grants at once would break each other
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
