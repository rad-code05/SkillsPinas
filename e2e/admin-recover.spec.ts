import { randomBytes } from "node:crypto";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, lockTestAccount, passwordIsValid, type TestAccount } from "./helpers/accounts";
import { expireSecondFactorAttempt } from "./helpers/clerk-fapi";
import { completeFirstSignIn, EMAIL_TEST_CODE, expectStepFits, expectUrlAfterClerk, formAlert, nextAuthenticatorCode } from "./helpers/admin-sign-in";

// Story 1.5 (#14), slice 1.5.0: "Forgot?" on the admin login. Work email → emailed
// code (424242 for "+clerk_test" addresses in Clerk's Test mode) → new password
// (signs out every other device) → the authenticator code is still required →
// "You're back in" → console. An unknown email sees the same screens.

const title = (page: Page, name: string) => page.getByRole("heading", { name });
const newPassword = () => `New-${randomBytes(12).toString("base64url")}`;
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "edge cases: desktop only");

/** The admin's first sign-in on another device (closed after): the authenticator key, its last code and the backup codes. */
async function firstSignInElsewhere(browser: Browser, info: TestInfo, admin: TestAccount) {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL });
  try {
    const page = await context.newPage();
    await setupClerkTestingToken({ page });
    return await completeFirstSignIn(page, admin);
  } finally {
    await context.close();
  }
}

/** The reset from "Forgot?" (on the login at `from`) up to its 2-step step; returns the new password. */
async function resetToSecondFactor(page: Page, email: string, from?: string): Promise<string> {
  await setupClerkTestingToken({ page });
  await openForgot(page, from);
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();
  await page.getByLabel("6-digit code").fill(EMAIL_TEST_CODE);
  await page.getByRole("button", { name: "Confirm" }).click();
  const password = newPassword();
  await page.getByLabel("New password (15 or more characters)").fill(password);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(title(page, "Enter your authenticator code.")).toBeVisible({ timeout: 30_000 });
  return password;
}

async function openForgot(page: Page, from = "/en/admin/login") {
  await page.goto(from);
  // "Forgot?" sits beside the Password label but after the field for the keyboard.
  await page.getByLabel("Password", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Forgot?" })).toBeFocused();
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(title(page, "Reset your password.")).toBeVisible();
  // A fresh page: Next keeps the login hidden in the DOM (Cache Components), so
  // its fields would be found twice.
  await page.reload();
}

test.describe("admin password reset", () => {
  let admin: TestAccount | undefined;

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("email code, new password, then the authenticator code; other devices are signed out (slice 1.5.0)", async ({ page, browser }, testInfo) => {
    // Up to a minute for the other device to notice its session ended.
    test.setTimeout(240_000);

    // Another device: the admin's first sign-in, left open on the console.
    const otherDevice = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    const other = await otherDevice.newPage();
    try {
      await setupClerkTestingToken({ page: other });
      const { secret, used } = await completeFirstSignIn(other, admin!);
      await expect(other.getByText("Signed in as E2E Admin.")).toBeVisible();

      // This device: "Forgot?" on the login keeps the page to return to.
      await setupClerkTestingToken({ page });
      await openForgot(page, "/en/admin/login?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2");
      await expect(page).toHaveURL(/\/en\/admin\/recover\?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2$/);
      await expect(page.getByText("Step 1 of 5")).toBeVisible();
      await expectStepFits(page, "Send code");

      // 1. Work email.
      await page.getByRole("button", { name: "Send code" }).click();
      await expect(formAlert(page)).toHaveText("Enter your work email.");
      await page.getByLabel("Work email").fill(admin!.email);
      await page.getByRole("button", { name: "Send code" }).click();

      // 2. Emailed code: the same words whether or not the account exists.
      await expect(title(page, "Enter the code.")).toBeFocused();
      await expect(page.getByText(`If ${admin!.email} has an admin account, we sent it a code. Check your inbox.`)).toBeVisible();
      await expect(page.getByText("Step 2 of 5")).toBeVisible();
      await expectStepFits(page, "Confirm");
      const codeBox = page.getByLabel("6-digit code");
      await codeBox.fill("000000");
      await page.getByRole("button", { name: "Confirm" }).click();
      await expect(formAlert(page)).toHaveText("That code is wrong or expired. Try again.");
      await codeBox.fill(EMAIL_TEST_CODE);
      await page.getByRole("button", { name: "Confirm" }).click();

      // 3. New password: 15 characters at least (Clerk's setting).
      await expect(title(page, "Choose a new password.")).toBeVisible();
      await expect(page.getByText("At least 15 characters. Don't reuse a password from another site.")).toBeVisible();
      await expect(page.getByText("You'll be signed out on every other device.")).toBeVisible();
      await expectStepFits(page, "Save password");
      const passwordBox = page.getByLabel("New password (15 or more characters)");
      await expect(passwordBox).toHaveAttribute("autocomplete", "new-password");
      await passwordBox.fill("fourteen-chars");
      await page.getByRole("button", { name: "Save password" }).click();
      await expect(formAlert(page)).toHaveText("Use at least 15 characters.");
      const password = newPassword();
      await passwordBox.fill(password);
      await page.getByRole("button", { name: "Save password" }).click();

      // 4. The authenticator code is still required: a new password alone never opens the console.
      await expect(title(page, "Enter your authenticator code.")).toBeVisible();
      await expect(page.getByText("2-step login stays on: your new password takes effect once you enter a code from your authenticator app.")).toBeVisible();
      await expect(page.getByText("Step 4 of 5")).toBeVisible();
      // A way out for an admin without their phone (the password is already saved).
      await expect(page.getByRole("link", { name: "Back to log in" })).toBeVisible();
      await expectStepFits(page, "Sign in");
      await page.getByLabel("Code from your authenticator app").fill(await nextAuthenticatorCode(secret, used));
      await page.getByRole("button", { name: "Sign in", exact: true }).click();

      // 5. Back in, then on to the page first asked for.
      await expect(title(page, "You're back in.")).toBeVisible();
      await expect(page.getByText("Signed in · 2-step verified")).toBeVisible();
      await expect(page.getByText("Step 5 of 5")).toBeVisible();
      await page.getByRole("button", { name: "Go to the admin console" }).click();
      await expectUrlAfterClerk(page, /\/en\/admin\/barangays\?page=2$/);
      await expect(page.getByText("Showing 51–100 of 336 barangays")).toBeVisible();

      // The other device was signed out: its open console notices once its
      // short-lived session token runs out, and asks to sign in again.
      await expect(other).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin&reason=expired$/, { timeout: 120_000 });
      await expect(other.getByText("Your session has ended. Please sign in again.")).toBeVisible();

      // The old password no longer works there; the new one does (then the code).
      await other.getByLabel("Work email").fill(admin!.email);
      await other.getByLabel("Password").fill(admin!.password);
      await other.getByRole("button", { name: "Continue" }).click();
      await expect(formAlert(other)).toHaveText("Wrong email or password.");
      await other.getByLabel("Password").fill(password);
      await other.getByRole("button", { name: "Continue" }).click();
      await expect(title(other, "Enter your authenticator code.")).toBeVisible();
    } finally {
      await otherDevice.close();
    }
  });

  test("a backup code works on the reset's 2-step step (slice 2.2.6, gap from 1.5.0)", async ({ page, browser }, testInfo) => {
    desktopOnly(testInfo);
    test.setTimeout(180_000);
    const { backupCodes } = await firstSignInElsewhere(browser, testInfo, admin!);
    await resetToSecondFactor(page, admin!.email);

    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await expect(title(page, "Enter a backup code.")).toBeFocused();
    await expect(page.getByText("2-step login stays on: your new password takes effect once you enter one of the backup codes you saved.")).toBeVisible();
    await page.getByLabel("One of your saved backup codes").fill(backupCodes[0]!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(title(page, "You're back in.")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to the admin console" }).click();
    await expectUrlAfterClerk(page, /\/en\/admin$/);
  });

  test("a reset whose 2-step attempt runs out starts again at step 1; the new password was never saved (slice 2.2.6, gap from 1.5.0)", async ({ page, browser }, testInfo) => {
    desktopOnly(testInfo);
    test.setTimeout(180_000);
    await firstSignInElsewhere(browser, testInfo, admin!);
    const password = await resetToSecondFactor(page, admin!.email, "/en/admin/login?next=%2Fen%2Fadmin%2Fbarangays");
    // Clerk applies the new password only when the second factor is accepted.
    expect(await passwordIsValid(admin!.externalId, password)).toBe(false);
    expect(await passwordIsValid(admin!.externalId, admin!.password)).toBe(true);

    // Clerk answers the code with "expired" (the attempt ran out): start again, keeping the page to return to.
    await expireSecondFactorAttempt(page);
    await page.getByLabel("Code from your authenticator app").fill("123456");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(title(page, "Reset your password.")).toBeFocused();
    await expect(formAlert(page)).toHaveText("This took too long. Enter your work email again.");
    await expect(page).toHaveURL(/\/en\/admin\/recover\?next=%2Fen%2Fadmin%2Fbarangays$/);
    expect(await passwordIsValid(admin!.externalId, admin!.password)).toBe(true);
  });

  test("a reset for an admin without 2-step yet goes on to the login's authenticator setup (slice 2.2.6, moved from the captain reset in P.1.0)", async ({ page }, testInfo) => {
    desktopOnly(testInfo);
    // A new admin who never finished the first sign-in (the runbook's step after another
    // admin removed the authenticator is the same). Clerk finishes the reset into a
    // session that must set up 2-step, and the reset sends it to the login's setup step.
    await setupClerkTestingToken({ page });
    await openForgot(page);
    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(title(page, "Enter the code.")).toBeFocused();
    await page.getByLabel("6-digit code").fill(EMAIL_TEST_CODE);
    await page.getByRole("button", { name: "Confirm" }).click();
    await page.getByLabel("New password (15 or more characters)").fill(newPassword());
    await page.getByRole("button", { name: "Save password" }).click();
    await expectUrlAfterClerk(page, /\/en\/admin\/login$/);
    await expect(title(page, "Set up your authenticator app.")).toBeVisible({ timeout: 30_000 });
    // Signed in already: no password to type again.
    await expect(page.getByLabel("6-digit code from the app").filter({ visible: true })).toBeVisible();
  });

  test("a lockout on the reset's 2-step step says so here, with when it ends (slice 2.2.6, gap from 1.5.0)", async ({ page, browser }, testInfo) => {
    desktopOnly(testInfo);
    test.setTimeout(180_000);
    const { secret, used } = await firstSignInElsewhere(browser, testInfo, admin!);
    await resetToSecondFactor(page, admin!.email);

    // Locked as too many wrong tries would lock it (the new password is already saved).
    await lockTestAccount(admin!);
    await page.getByLabel("Code from your authenticator app").fill(await nextAuthenticatorCode(secret, used));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText(/^Too many wrong tries, so this account is locked\. (Try again after .+\.|Ask another admin to unlock it\.)$/);
    // Stays on the reset (the login would only say it after another try).
    await expect(page).toHaveURL(/\/en\/admin\/recover$/);
    await expect(title(page, "Enter your authenticator code.")).toBeVisible();
  });
});

test("an unknown email sees the same screens, and every code is wrong (slice 1.5.0)", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await openForgot(page);
  const email = `e2e-nobody-${randomBytes(4).toString("hex")}+clerk_test@example.com`;
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();

  await expect(title(page, "Enter the code.")).toBeVisible();
  await expect(page.getByText(`If ${email} has an admin account, we sent it a code. Check your inbox.`)).toBeVisible();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("button", { name: "New code sent" })).toBeVisible();
  // Even the code Test mode accepts for real accounts.
  await page.getByLabel("6-digit code").fill(EMAIL_TEST_CODE);
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(formAlert(page)).toHaveText("That code is wrong or expired. Try again.");

  // Back to the login at any step.
  await page.getByRole("link", { name: "Back to log in" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await expect(title(page, "Sign in to the admin console.")).toBeVisible();
});

test("the reset page works in Tagalog and Bisaya too (slice 1.5.0)", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await page.goto("/tl/admin/login");
  await page.getByRole("link", { name: "Nakalimutan?" }).click();
  await expect(title(page, "I-reset ang password mo.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Hakbang 1 sa 5")).toBeVisible();
  await expectStepFits(page, "Ipadala ang code");
  await page.getByRole("link", { name: "Bisaya" }).click();
  await expect(page).toHaveURL(/\/ceb\/admin\/recover$/);
  // A fresh page: Next keeps the Tagalog page hidden in the DOM (Cache Components).
  await page.reload();
  await expect(title(page, "I-reset ang imong password.")).toBeVisible();
  await expectStepFits(page, "Ipadala ang code");
});

test("coming back to the reset after leaving it starts again at step 1 (slice 2.2.6, moved from the captain reset in P.1.0)", async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  // No reloads: an admin arrives by client navigation, so Next keeps the login and the
  // reset alive but hidden (Cache Components); fields are found among the visible ones.
  const email = () => page.getByLabel("Work email").filter({ visible: true });
  await setupClerkTestingToken({ page });
  await page.goto("/en/admin/login");
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(title(page, "Reset your password.")).toBeVisible();
  await email().fill(`e2e-nobody-${randomBytes(4).toString("hex")}+clerk_test@example.com`);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();

  // Leave by the page's own link.
  await page.getByRole("link", { name: "Back to log in" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await expect(title(page, "Sign in to the admin console.")).toBeVisible();

  // Back again by "Forgot?": step 1, nothing kept.
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(title(page, "Reset your password.")).toBeVisible();
  await expect(page.getByText("Step 1 of 5").filter({ visible: true })).toBeVisible();
  await expect(email()).toHaveValue("");

  // And by the browser's Back button, after moving on to the code step again.
  await email().fill(`e2e-nobody-${randomBytes(4).toString("hex")}+clerk_test@example.com`);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/en\/admin\/recover$/);
  await expect(title(page, "Reset your password.")).toBeVisible();
  await expect(page.getByText("Step 1 of 5").filter({ visible: true })).toBeVisible();
});

for (const [from, forgot] of [
  ["/en/admin/login", "Forgot?"],
  ["/tl/admin/login", "Nakalimutan?"],
] as const) {
  test(`"Forgot?" never covers the password field on ${from} (slice 2.2.6 design check, moved in P.1.0)`, async ({ page }) => {
    await setupClerkTestingToken({ page });
    await page.goto(from);
    const link = page.getByRole("link", { name: forgot });
    const password = page.getByLabel("Password", { exact: true });
    const email = page.locator("input[type='email']").first();
    await expect(email).toBeEditable();
    const [linkBox, fieldBox, emailBox] = await Promise.all([link.boundingBox(), password.boundingBox(), email.boundingBox()]);
    if (!linkBox || !fieldBox || !emailBox) throw new Error("Forgot?, the email or the password field isn't on the page");
    // The link's 44 px tap area sits between the two fields, over neither.
    expect(linkBox.height).toBeGreaterThanOrEqual(44);
    expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(fieldBox.y);
    expect(linkBox.y).toBeGreaterThanOrEqual(emailBox.y + emailBox.height);
    // A tap on the field's top edge under the link reaches the field (16 px in: clear of the 12 px rounded corner).
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.tagName ?? null,
      [fieldBox.x + fieldBox.width - 16, fieldBox.y + 2] as const,
    );
    expect(hit).toBe("INPUT");
  });
}
