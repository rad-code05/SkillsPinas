import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, type Page } from "@playwright/test";
import { authenticatorCode, backupCodeItems, nextAuthenticatorCode, readAuthenticatorKey } from "./admin-sign-in";
import { testIp } from "./invites";

// The captain join up to the documents step (slice 2.2.2): invite link → password →
// authenticator → backup codes → one fresh code. One Clerk ticket per call.

export const joinPassword = () => `Kapitan e2e ${crypto.randomUUID()} 2026`;

export async function joinToDocuments(page: Page, code: string): Promise<void> {
  // Clerk's testing token lets the sign-up past its bot check.
  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${code}`);
  await expect(page.getByRole("heading", { name: "Your invite." })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
  await page.getByLabel("Password", { exact: true }).fill(joinPassword());
  await page.getByRole("button", { name: "Create my account" }).click();

  await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeFocused({ timeout: 30_000 });
  const key = await readAuthenticatorKey(page);
  const setupCode = authenticatorCode(key);
  await page.getByLabel("6-digit code from the app").fill(setupCode);
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();

  await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeFocused({ timeout: 30_000 });
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Check your authenticator app." })).toBeFocused({ timeout: 30_000 });
  await page.getByLabel("6-digit code from the app").fill(await nextAuthenticatorCode(key, setupCode));
  await page.getByRole("button", { name: "Finish setting up" }).click();
  await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeFocused({ timeout: 30_000 });
}
