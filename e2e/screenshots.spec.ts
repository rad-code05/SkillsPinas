import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createTestAdmin, createTestHelpdesk, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";

// Layout regressions fail CI (CLAUDE.md, Dusk theme): screenshots of the admin
// screens on each project (desktop 1440, phones 360 and 430), compared with the
// baselines in e2e/__screenshots__/.
//
// Baselines are Linux-only: fonts and anti-aliasing differ per OS, so they come
// from the CI Playwright container. Locally (Windows) these tests are skipped.
// A missing or changed baseline: CI fails and uploads the new images
// ("screenshots" artifact); look at them, then commit them (docs/gotchas.md).

test.skip(process.platform !== "linux", "Screenshot baselines are Linux-only (made in CI)");
test.describe.configure({ timeout: 90_000 });

/** The visible screen only (not the full page): the bar, the heading and what follows. */
const shot = (page: Page, name: string, mask: Locator[] = []) =>
  expect(page).toHaveScreenshot(`${name}.png`, { maxDiffPixelRatio: 0.001, mask });

test("admin login", async ({ page }) => {
  await page.goto("/en/admin/login");
  await expect(page.getByLabel("Work email")).toBeEditable();
  await shot(page, "admin-login");
});

test.describe("signed in", () => {
  let admin: TestAccount | undefined;

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("admin console home and barangay list", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await expect(page.getByRole("heading", { name: "Admin console." })).toBeVisible();
    await shot(page, "admin-home");

    await page.goto("/en/admin/barangays");
    await expect(page.getByText("Showing 1–50 of 336 barangays")).toBeVisible();
    // No status since slice P.1.0: nothing on page 1 changes between runs, so no mask.
    await shot(page, "admin-barangays");
  });
});

// Slice P.2.0: Helpdesk home under the helpdesk bar (empty queue until P.4).
test("helpdesk home", async ({ page }) => {
  let helpdesk: TestAccount | undefined;
  try {
    helpdesk = await createTestHelpdesk();
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, helpdesk, /\/en\/helpdesk$/);
    await expect(page.getByRole("heading", { name: "No workers to check" })).toBeVisible();
    await shot(page, "helpdesk-home");
  } finally {
    await deleteTestAccount(helpdesk);
  }
});
