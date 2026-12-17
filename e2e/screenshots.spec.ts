import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";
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
const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { maxDiffPixelRatio: 0.001 });

test("admin login", async ({ page }) => {
  await page.goto("/en/admin/login");
  await expect(page.getByLabel("Work email")).toBeEditable();
  await shot(page, "admin-login");
});

test("captain join, code step (slice 2.2.0)", async ({ page }) => {
  await page.goto("/en/join");
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeEditable();
  await shot(page, "join-code");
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

  test("admin console home, barangay list and invites", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await expect(page.getByRole("heading", { name: "Admin console." })).toBeVisible();
    await shot(page, "admin-home");

    await page.goto("/en/admin/barangays");
    await expect(page.getByText("Showing 1–50 of 335 barangays")).toBeVisible();
    await shot(page, "admin-barangays");

    // Slices 2.1.0 and 2.1.1: the "New invite" card only. The sent-invites list beside
    // it shows the invites the parallel e2e tests are making, and today's dates, so a
    // whole-screen image would change every run; the list's fit is checked in
    // admin-invites.spec.ts. The picker's first rows are A-names, far from the
    // barangays the invite e2e uses, so their states don't change this image.
    await page.goto("/en/admin/invites");
    await expect(page.getByRole("heading", { name: "Invite a captain." })).toBeVisible();
    await expect(page.getByRole("radiogroup").getByRole("radio").first()).toBeAttached();
    await expect(page.locator('section[aria-labelledby="invite-form-title"]')).toHaveScreenshot("admin-invites-form.png", {
      maxDiffPixelRatio: 0.001,
    });
  });
});
