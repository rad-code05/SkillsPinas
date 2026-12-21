import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, type Page } from "@playwright/test";
import { EMAIL_TEST_CODE, authenticatorCode, backupCodeItems, nextAuthenticatorCode, readAuthenticatorKey } from "./admin-sign-in";
import { testIp } from "./invites";

// The captain join up to the documents step (slice 2.2.2): invite link → password →
// authenticator → backup codes → one fresh code. One Clerk ticket per call.
// `stopAt` ends on an earlier screen (slice 2.2.3: a reload there). Returns what a
// later sign-in needs: the password and the authenticator key (once set up).

export const joinPassword = () => `Kapitan e2e ${crypto.randomUUID()} 2026`;

export type JoinedAccount = { password: string; key: string; lastCode: string };

export async function joinToDocuments(page: Page, code: string, stopAt?: "authenticator" | "backup"): Promise<JoinedAccount> {
  // Clerk's testing token lets the sign-up past its bot check.
  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${code}`);
  await expect(page.getByRole("heading", { name: "Your invite." })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
  const password = joinPassword();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create my account" }).click();

  await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeFocused({ timeout: 30_000 });
  if (stopAt === "authenticator") return { password, key: "", lastCode: "" };
  const key = await readAuthenticatorKey(page);
  const setupCode = authenticatorCode(key);
  await page.getByLabel("6-digit code from the app").fill(setupCode);
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();

  await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeFocused({ timeout: 30_000 });
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  if (stopAt === "backup") return { password, key, lastCode: setupCode };
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Check your authenticator app." })).toBeFocused({ timeout: 30_000 });
  const confirmCode = await nextAuthenticatorCode(key, setupCode);
  await page.getByLabel("6-digit code from the app").fill(confirmCode);
  await page.getByRole("button", { name: "Finish setting up" }).click();
  await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeFocused({ timeout: 30_000 });
  return { password, key, lastCode: confirmCode };
}

/**
 * The general sign-in with email and password, then a fresh code from the app
 * (never the last one used: Clerk refuses a code twice). Ends where the page leads.
 */
export async function signInWithAuthenticator(page: Page, email: string, account: JoinedAccount): Promise<string> {
  await setupClerkTestingToken({ page });
  if (!/\/sign-in/.test(page.url())) await page.goto("/en/sign-in");
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Continue" }).click();
  await passEmailCheckIfAsked(page);
  await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeFocused({ timeout: 30_000 });
  const code = await nextAuthenticatorCode(account.key, account.lastCode);
  await page.getByLabel("Code from your authenticator app").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  return code;
}

/** Clerk asks for an emailed code on a device it doesn't know yet (test emails take 424242). */
export async function passEmailCheckIfAsked(page: Page): Promise<void> {
  const email = page.getByRole("heading", { name: "Check your email." });
  const next = page.getByRole("heading", { name: /^(Enter your authenticator code|Set up your authenticator app|Enter your invite code)\.$/ });
  await expect(email.or(next)).toBeVisible({ timeout: 30_000 });
  if (!(await email.isVisible())) return;
  await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
  await page.getByRole("button", { name: "Confirm" }).click();
}
