import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, createTestUser, deleteTestAccount, endTestSessions, lockTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn, EMAIL_TEST_CODE, expectStepFits, expectUrlAfterClerk, formAlert, nextAuthenticatorCode } from "./helpers/admin-sign-in";

// Story 1.4 (#13): a returning admin signs in with password + authenticator code,
// or a backup code instead (each works once). Each test first runs the shortest
// first sign-in (story 1.3), then signs out.

async function signInWithPassword(page: Page, admin: TestAccount) {
  await page.getByLabel("Work email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
}

async function signOut(page: Page) {
  // Enabled, not still "Signing out..." from an earlier visit (Next keeps the hidden console).
  const button = page.getByRole("button", { name: "Sign out" });
  await expect(button).toBeEnabled();
  await button.click();
  await expectUrlAfterClerk(page, /\/en\/admin\/login$/);
}

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true });

async function signInWithBackupCode(page: Page, admin: TestAccount, code: string) {
  await signInWithPassword(page, admin);
  await page.getByRole("button", { name: "Use a backup code instead" }).click();
  await page.getByLabel("One of your saved backup codes").fill(code);
  await signInButton(page).click();
}

test.describe("returning admin sign-in", () => {
  let admin: TestAccount | undefined;

  // The first sign-in runs first, and the Clerk Backend API can be slow.
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("password, then the authenticator code, then the console (slice 1.4.0)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    const { secret, used } = await completeFirstSignIn(page, admin!);
    await signOut(page);

    // The everyday flow has 3 steps; a known device with 2-step on gets no emailed code.
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
    await signInWithPassword(page, admin!);
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expectStepFits(page, "Sign in");
    const codeBox = page.getByLabel("Code from your authenticator app");
    await expect(codeBox).toHaveAttribute("inputmode", "numeric");
    await expect(codeBox).toHaveAttribute("autocomplete", "one-time-code");

    await codeBox.fill("000000");
    await signInButton(page).click();
    await expect(formAlert(page)).toHaveText("That code is wrong or expired. Try again.");

    await codeBox.fill(await nextAuthenticatorCode(secret, used));
    await signInButton(page).click();
    await expectUrlAfterClerk(page, /\/en\/admin$/);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();

    // Signing out a second time in the same tab works: Next kept the console from
    // the first visit hidden, and its button must not still be "Signing out...".
    await signOut(page);
  });

  test("a backup code instead of the authenticator code works once (slice 1.4.1)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    const { backupCodes } = await completeFirstSignIn(page, admin!);
    const [backupCode] = backupCodes;
    await signOut(page);

    await signInWithPassword(page, admin!);
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    const title = page.getByRole("heading", { name: "Enter a backup code." });
    await expect(title).toBeVisible();
    await expect(title).toBeFocused();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expectStepFits(page, "Sign in");
    const codeBox = page.getByLabel("One of your saved backup codes");
    await expect(codeBox).toHaveAttribute("autocomplete", "one-time-code");
    await expect(codeBox).not.toHaveAttribute("inputmode", "numeric");

    // Empty, then a code that doesn't exist.
    await signInButton(page).click();
    await expect(formAlert(page)).toHaveText("Enter one of your backup codes.");
    await codeBox.fill("zzzz9999");
    await signInButton(page).click();
    await expect(formAlert(page)).toHaveText("That code didn't work. Check it, or try another backup code.");

    // Switching modes and back clears the box and the message.
    await page.getByRole("button", { name: "Use your authenticator code instead" }).click();
    await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await expect(codeBox).toHaveValue("");
    await expect(formAlert(page)).toBeEmpty();

    // The real code, typed in capitals with the spaces a copy from a file can bring.
    await codeBox.fill(` ${backupCode.toUpperCase()} `);
    await signInButton(page).click();
    await expectUrlAfterClerk(page, /\/en\/admin$/);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
    await signOut(page);

    // The same code a second time is refused.
    await signInWithPassword(page, admin!);
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await codeBox.fill(backupCode);
    await signInButton(page).click();
    await expect(formAlert(page)).toHaveText("That code didn't work. Check it, or try another backup code.");
    await expect(page).toHaveURL(/\/en\/admin\/login$/);

    // Back starts over in the authenticator mode.
    await page.getByRole("button", { name: "Back" }).click();
    await signInWithPassword(page, admin!);
  });

  test("a locked account says when to try again (slice 1.4.2)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await signOut(page);
    await lockTestAccount(admin!);

    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    // The instance locks for 1 hour (Clerk dashboard, phase-1.md): an end time, in this browser's clock
    // (with the day too when it ends after midnight).
    await expect(formAlert(page)).toHaveText(/^Too many wrong tries, so this account is locked\. Try again after (.+, )?\d{1,2}:\d{2}\s?[AP]M\.$/);
    await expect(page.getByText("Step 1 of 3")).toBeVisible();

    // The same in Tagalog.
    await page.goto("/tl/admin/login");
    await page.getByLabel("Email sa trabaho").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Magpatuloy" }).click();
    await expect(formAlert(page)).toContainText("naka-lock ang account na ito. Subukan ulit pagkalipas ng");
  });

  test("returns to the admin page asked for, never off-site; an ended session says sign in again (slice 1.4.3)", async ({ page }) => {
    // Up to a minute waiting for the ended session's token to run out.
    test.setTimeout(180_000);
    await setupClerkTestingToken({ page });
    const { secret, used, backupCodes } = await completeFirstSignIn(page, admin!);
    await signOut(page);
    const expiredNotice = page.getByText("Your session has ended. Please sign in again.");

    // A return path to another site is ignored: the console.
    await page.goto(`/en/admin/login?next=${encodeURIComponent("https://evil.example/en/admin")}`);
    await signInWithBackupCode(page, admin!, backupCodes[0]);
    await expectUrlAfterClerk(page, /\/en\/admin$/);
    await signOut(page);
    await page.goto("/en/admin/login?next=//evil.example/en/admin");
    await signInWithBackupCode(page, admin!, backupCodes[1]);
    await expectUrlAfterClerk(page, /\/en\/admin$/);
    await signOut(page);

    // Signed out on purpose, then a deep link: the login keeps the page, without
    // "Please sign in again" (only an ended session says that).
    await page.goto("/en/admin/barangays?page=2");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2$/);
    // The form shows once Clerk has loaded, when the notice would too.
    await expect(page.getByLabel("Work email")).toBeVisible();
    await expect(expiredNotice).toHaveCount(0);
    // Switching language keeps it too, in that language.
    // The Tagalog page reads it as /tl/admin/barangays?page=2.
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page).toHaveURL(/\/tl\/admin\/login\?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2$/);
    await expect(page.getByText("Hakbang 1 sa 3")).toBeVisible();
    // Back in English: the link carries the Tagalog page's version.
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Ftl%2Fadmin%2Fbarangays%3Fpage%3D2$/);
    // A fresh page: Next keeps the Tagalog login hidden in the DOM (Cache Components).
    await page.reload();

    await signInWithPassword(page, admin!);
    await page.getByLabel("Code from your authenticator app").fill(await nextAuthenticatorCode(secret, used));
    await signInButton(page).click();
    await expectUrlAfterClerk(page, /\/en\/admin\/barangays\?page=2$/);
    await expect(page.getByText("Showing 51–100 of 336 barangays")).toBeVisible();

    // The session ends (Clerk ends it on its lifetime; the server sees the same)
    // while the console is open: the page notices by itself once its short-lived
    // session token runs out (up to a minute), and goes back to the login with the
    // message; signing in again returns to the same page.
    await endTestSessions(admin!);
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2&reason=expired$/, { timeout: 120_000 });
    await expect(expiredNotice).toBeVisible();
    await expectStepFits(page, "Continue");
    await signInWithBackupCode(page, admin!, backupCodes[2]);
    await expectUrlAfterClerk(page, /\/en\/admin\/barangays\?page=2$/);
    await expect(page.getByText("Showing 51–100 of 336 barangays")).toBeVisible();

    // Said once: after signing out, nothing about an ended session.
    await signOut(page);
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin$/);
    // The form shows once Clerk has loaded, when the notice would too.
    await expect(page.getByLabel("Work email")).toBeVisible();
    await expect(expiredNotice).toHaveCount(0);
  });
});

test.describe("a non-admin at the admin sign-in", () => {
  let plainUser: TestAccount | undefined;
  let admin: TestAccount | undefined;
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async () => {
    plainUser = undefined;
    admin = undefined;
    plainUser = await createTestUser();
  });

  test.afterEach(async () => {
    await Promise.all([deleteTestAccount(plainUser), deleteTestAccount(admin)]);
  });

  async function refusePlainUser(page: Page) {
    await page.goto("/en/admin/login");
    await page.getByLabel("Work email").fill(plainUser!.email);
    await page.getByLabel("Password").fill(plainUser!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
    await page.getByRole("button", { name: "Confirm" }).click();
    await expectUrlAfterClerk(page, /\/en\/admin\/login\?reason=not-allowed$/);
    await expect(formAlert(page)).toHaveText("This account can't open the admin console.");
  }

  test("then an admin in the same tab can reload during setup (slice 1.4.2)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    admin = await createTestAdmin();
    await refusePlainUser(page);

    await page.getByLabel("Work email").fill(admin.email);
    await page.getByLabel("Password").fill(admin.password);
    await page.getByRole("button", { name: "Continue" }).click();
    // The old "?reason=not-allowed" is dropped once a new password is accepted.
    await expectUrlAfterClerk(page, /\/en\/admin\/login$/);
    await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
    await page.getByRole("button", { name: "Confirm" }).click();
    const setup = page.getByRole("heading", { name: "Set up your authenticator app." });
    await expect(setup).toBeVisible();

    await page.reload();
    await expect(setup).toBeVisible();
    await expect(formAlert(page)).toBeEmpty();
  });

  test("is refused before setting up an authenticator (slice 1.4.2)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await page.goto("/en/admin/login");
    await page.getByLabel("Work email").fill(plainUser!.email);
    await page.getByLabel("Password").fill(plainUser!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    // A new device: the emailed code comes first (Clerk Device Trust).
    await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
    await page.getByRole("button", { name: "Confirm" }).click();

    // Signed out, staying on the login page with the reason (not sent to the home page).
    await expectUrlAfterClerk(page, /\/en\/admin\/login\?reason=not-allowed$/);
    await expect(formAlert(page)).toHaveText("This account can't open the admin console.");
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
    await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toHaveCount(0);

    // Signed out: the console still sends the browser to the login page.
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin$/);
  });
});

