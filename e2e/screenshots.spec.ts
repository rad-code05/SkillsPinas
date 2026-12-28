import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { captainTestEmail, createTestAdmin, deleteClerkUsers, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { authenticatorCode, backupCodeItems, completeFirstSignIn, nextAuthenticatorCode, readAuthenticatorKey } from "./helpers/admin-sign-in";
import { deleteSeededInvite, seedInvite, testIp, type SeededInvite } from "./helpers/invites";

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

test("captain join, code step (slice 2.2.0)", async ({ page }) => {
  await page.goto("/en/join");
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeEditable();
  await shot(page, "join-code");
});

test("general sign-in (slice 2.2.3)", async ({ page }) => {
  await page.goto("/en/sign-in");
  await expect(page.getByLabel("Email", { exact: true })).toBeEditable();
  await shot(page, "sign-in");
});

test("captain password reset (slice 2.2.6)", async ({ page }) => {
  await page.goto("/en/sign-in/recover");
  await expect(page.getByLabel("Email", { exact: true })).toBeEditable();
  await shot(page, "sign-in-recover");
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
    await expect(page.getByText("Showing 1–50 of 336 barangays")).toBeVisible();
    // Slice 2.3.0: the status cells are masked (table column, phone card line; both
    // fixed-size boxes). Parallel e2e tests seed invites to random barangays, so a chip
    // on page 1 can change between runs; the statuses are checked in admin-barangays.spec.ts.
    await shot(page, "admin-barangays", [page.locator("tbody td:nth-child(4):visible, main ul > li > span:last-child:visible")]);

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

// Slice 2.2.1: the captain's account screens. What changes every run (the email,
// the QR code and key, the backup codes) is masked.
test.describe("captain account", () => {
  let invite: SeededInvite | undefined;
  let email = "";

  test.afterEach(async () => {
    try {
      await deleteSeededInvite(invite);
    } finally {
      await deleteClerkUsers(email);
    }
  });

  test("password, authenticator, backup codes, confirm, documents", async ({ page }) => {
    email = captainTestEmail();
    invite = await seedInvite({ email });
    await setupClerkTestingToken({ page });
    await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
    await page.goto(`/en/join#code=${invite.code}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
    await shot(page, "join-password", [page.getByRole("group", { name: "Email" })]);

    await page.getByLabel("Password", { exact: true }).fill(`Kapitan shot ${crypto.randomUUID()} 2026`);
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeFocused({ timeout: 30_000 });
    const key = await readAuthenticatorKey(page);
    await shot(page, "join-authenticator", [page.locator("main svg:has(title)"), page.locator("main code")]);

    const setupCode = authenticatorCode(key);
    await page.getByLabel("6-digit code from the app").fill(setupCode);
    await page.getByRole("button", { name: "Turn on 2-step login" }).click();
    await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeFocused({ timeout: 30_000 });
    await shot(page, "join-backup", [backupCodeItems(page)]);

    await page.getByLabel("I've saved these backup codes").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Check your authenticator app." })).toBeFocused({ timeout: 30_000 });
    await shot(page, "join-confirm");

    await page.getByLabel("6-digit code from the app").fill(await nextAuthenticatorCode(key, setupCode));
    await page.getByRole("button", { name: "Finish setting up" }).click();
    await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeFocused({ timeout: 30_000 });
    // The attestation names the seeded invite's barangay, a different one each run:
    // the same name every time, so its line wrapping (and all below it) is stable.
    await page.locator("label", { hasText: "current barangay captain of" }).evaluate((label, name) => {
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) node.textContent = node.textContent!.replace(name, "Sample");
    }, invite.barangay);
    await expect(page.locator("label", { hasText: "current barangay captain of Sample." })).toBeVisible();
    await shot(page, "join-documents");
  });
});
