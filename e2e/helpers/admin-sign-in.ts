import { expect, type Page } from "@playwright/test";
import * as OTPAuth from "otpauth";
import type { TestAccount } from "./accounts";

// Shared steps for the admin sign-in tests (stories 1.3 and 1.4), against the real
// Clerk development instance in Test mode: the emailed code for "+clerk_test"
// addresses is 424242.

export const EMAIL_TEST_CODE = "424242";

export function authenticatorCode(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret.replace(/\s/g, "")), digits: 6, period: 30, algorithm: "SHA1" }).generate();
}

/**
 * A code from a newer 30-second window than `used`: Clerk refuses a code that
 * was already used, so a test that signs in twice waits for the next one.
 */
export async function nextAuthenticatorCode(secret: string, used: string) {
  for (let waited = 0; waited <= 35; waited++) {
    const code = authenticatorCode(secret);
    if (code !== used) return code;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("no new authenticator code after 35 s (is the clock stuck?)");
}

export async function readAuthenticatorKey(page: Page) {
  const key = page.locator("code").first();
  await expect(key).toHaveText(/^[A-Z2-7 ]{16,}$/);
  return (await key.textContent())!;
}

/**
 * The backup codes shown on the backup step. Scoped to the named list: a step list
 * with a one-word item would also match a pattern alone.
 */
export const backupCodeItems = (page: Page) =>
  page.getByRole("list", { name: "Your backup codes" }).getByRole("listitem");

/** The shortest first sign-in (story 1.3), for tests about what comes after it. */
/** The staff first sign-in; ends on the person's home (the console, or Helpdesk home: slice P.2.0). */
export async function completeFirstSignIn(page: Page, account: TestAccount, home: RegExp = /\/en\/admin$/) {
  await page.goto("/en/admin/login");
  await page.getByLabel("Work email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
  await page.getByRole("button", { name: "Confirm" }).click();
  const secret = await readAuthenticatorKey(page);
  const used = authenticatorCode(secret);
  await page.getByLabel("6-digit code from the app").fill(used);
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  const backupCodes = await backupCodeItems(page).allTextContents();
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expectUrlAfterClerk(page, home);
  return { secret, used, backupCodes };
}

/**
 * A URL check right after a Clerk round trip (password, code, sign-out). The Clerk
 * dev instance sometimes needs more than Playwright's 5 s ("FAPI request failed
 * after 4 attempts", four runs in December 2026), so these get one longer timeout.
 */
export const CLERK_ROUND_TRIP_MS = 15_000;
export async function expectUrlAfterClerk(page: Page, url: RegExp) {
  await expect(page).toHaveURL(url, { timeout: CLERK_ROUND_TRIP_MS });
}

/** Each step fits the screen (no sideways scroll) and its main button is full height. */
export async function expectStepFits(page: Page, button: string) {
  // Against the screen width set for the project: on a phone, the layout viewport
  // (window.innerWidth) grows to fit content that is too wide.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
  const box = await page.getByRole("button", { name: button, exact: true }).boundingBox();
  expect(box?.height ?? 0, `"${button}" button height`).toBeGreaterThanOrEqual(48);
}

/** Our form's error line (Next.js has its own, empty, role="alert" route announcer). */
export const formAlert = (page: Page) => page.locator('form [role="alert"]');
