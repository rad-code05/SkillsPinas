import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn, expectStepFits, formAlert, nextAuthenticatorCode } from "./helpers/admin-sign-in";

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
  // Enabled, not still "Signing out…" from an earlier visit (Next keeps the hidden console).
  const button = page.getByRole("button", { name: "Sign out" });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
}

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true });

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
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();

    // Signing out a second time in the same tab works: Next kept the console from
    // the first visit hidden, and its button must not still be "Signing out…".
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
    await expect(formAlert(page)).toHaveText("That code didn’t work. Check it, or try another backup code.");

    // Switching modes and back clears the box and the message.
    await page.getByRole("button", { name: "Use your authenticator code instead" }).click();
    await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await expect(codeBox).toHaveValue("");
    await expect(formAlert(page)).toBeEmpty();

    // The real code, typed in capitals with the spaces a copy from a file can bring.
    await codeBox.fill(` ${backupCode.toUpperCase()} `);
    await signInButton(page).click();
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
    await signOut(page);

    // The same code a second time is refused.
    await signInWithPassword(page, admin!);
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await codeBox.fill(backupCode);
    await signInButton(page).click();
    await expect(formAlert(page)).toHaveText("That code didn’t work. Check it, or try another backup code.");
    await expect(page).toHaveURL(/\/en\/admin\/login$/);

    // Back starts over in the authenticator mode.
    await page.getByRole("button", { name: "Back" }).click();
    await signInWithPassword(page, admin!);
  });
});
