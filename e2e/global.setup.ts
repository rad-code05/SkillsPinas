import { clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";
import { deleteLeftoverTestAccounts } from "./helpers/accounts";

// One Clerk Testing Token for the whole run, so Clerk's bot protection lets the
// test browser through (development instance only).
setup.describe.configure({ mode: "serial" });

setup("Clerk testing token", async () => {
  await clerkSetup({
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    secretKey: process.env.CLERK_SECRET_KEY,
    // playwright.config.ts already loaded .env.local.
    dotenv: false,
  });
});

setup("leftover e2e accounts are removed", async () => {
  await deleteLeftoverTestAccounts();
});
