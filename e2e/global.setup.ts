import { clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";
import { deleteLeftoverTestAccounts } from "./helpers/accounts";
import { deleteLeftoverSeededInvites } from "./helpers/invites";
import { repairAllGrants } from "./helpers/local-db";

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
  await deleteLeftoverSeededInvites();
});

// A db-errors run that was killed half-way may have left a grant revoked: repair it
// before any test, not only in db-errors (which runs last, and only if the rest pass).
setup("database grants are as the migrations set them", repairAllGrants);
