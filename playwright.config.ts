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

// Set PORT to avoid testing a different app already running on 3000.
const PORT = Number(process.env.PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;

// Per-PR matrix: desktop + the smallest and a large phone (CLAUDE.md).
// The full 8-phone x 3-language matrix runs nightly (added with the first real screens).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Locally at most 3 at once: more parallel sign-ins against the Clerk development
  // instance (one IP) time out at random (seen with 6 workers in slice 1.4.2).
  workers: process.env.CI ? 1 : 3,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    // Gets a Clerk Testing Token once, before any browser test.
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "phone-360",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
    {
      name: "phone-430",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 430, height: 932 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
      },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
