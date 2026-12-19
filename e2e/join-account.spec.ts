import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { captainTestEmail, clerkUserIds, deleteClerkUsers } from "./helpers/accounts";
import { authenticatorCode, backupCodeItems, nextAuthenticatorCode, readAuthenticatorKey } from "./helpers/admin-sign-in";
import { deleteSeededInvite, joinedApplication, seedInvite, setInviteStatus, testIp, type SeededInvite } from "./helpers/invites";

// Slice 2.2.1 (story 2.2, #45): after a valid code the captain creates their account
// (Clerk invitation ticket, password 15+), which claims the invite, then sets up the
// authenticator app and saves the backup codes. Each test is its own visitor
// (x-real-ip) and makes one Clerk ticket (Clerk allows 100 an hour per instance).

test.describe.configure({ timeout: 120_000 });

const made: { invite: SeededInvite; email: string }[] = [];
test.afterEach(async () => {
  for (const { invite, email } of made.splice(0)) {
    // The local rows first: a Clerk hiccup must not leave them behind (pgTAP counts rows).
    try {
      await deleteSeededInvite(invite);
    } finally {
      await deleteClerkUsers(email);
    }
  }
});

async function seedCaptainInvite() {
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  made.push({ invite, email });
  return { invite, email };
}

// In <main>: Next's route announcer (outside it) is an alert too, filled after a refresh.
const errorLine = (page: Page) => page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ });
const passwordBox = (page: Page) => page.getByLabel("Password", { exact: true });
const GOOD_PASSWORD = `Kapitan e2e ${crypto.randomUUID()} 2026`;

async function openInvite(page: Page, code: string) {
  // Clerk's testing token lets the sign-up past its bot check (as in the admin tests).
  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${code}`);
  await expect(page.getByRole("heading", { name: "Your invite." })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("a captain creates the account: password, authenticator, backup codes; the invite is claimed", async ({ page, browser }) => {
  const { invite, email } = await seedCaptainInvite();
  await openInvite(page, invite.code);

  // The invite's email, fixed; step 2 of 6.
  // The whole address shows as text (it wraps on a phone, never cut off), not in a box.
  const shownEmail = page.getByRole("group", { name: "Email" });
  await expect(shownEmail).toContainText(email);
  expect(await shownEmail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveCount(0);
  await expect(page.getByText("Step 2 of 6")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // 14 characters is one short; nothing reaches Clerk.
  await passwordBox(page).fill("a".repeat(14));
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(errorLine(page)).toHaveText("Use at least 15 characters.");
  expect(await clerkUserIds(email)).toEqual([]);

  await passwordBox(page).fill(GOOD_PASSWORD);
  await page.getByRole("button", { name: "Create my account" }).click();

  // Authenticator only: the note says so, the code comes from the secret.
  await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeFocused({ timeout: 30_000 });
  await expect(page.getByText("Captains use an authenticator app only.", { exact: false })).toBeVisible();
  await expect(page.getByText("Step 3 of 6")).toBeVisible();
  expect(await joinedApplication(invite.code)).toEqual({ invite_status: "used", application_status: "unfinished", display_name: invite.fullName });
  // The account exists: no way back to another code (slice 2.2.4).
  await expect(page.getByRole("button", { name: "Use a different code" })).toHaveCount(0);

  const key = await readAuthenticatorKey(page);
  const setupCode = authenticatorCode(key);
  await page.getByLabel("6-digit code from the app").fill(setupCode);
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();

  await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeFocused({ timeout: 30_000 });
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  expect(await fits(page)).toBe(true);
  // The tick is required.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(errorLine(page)).toHaveText("Tick the box to confirm you've saved your backup codes.");
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Setting up the app is not a 2-step login (Clerk): one fresh code verifies this session.
  await expect(page.getByRole("heading", { name: "Check your authenticator app." })).toBeFocused({ timeout: 30_000 });
  await expect(page.getByText("Step 4 of 6")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByLabel("6-digit code from the app").fill("000000");
  await page.getByRole("button", { name: "Finish setting up" }).click();
  await expect(errorLine(page)).toHaveText("That code is wrong or expired. Try again.");
  await page.getByLabel("6-digit code from the app").fill(await nextAuthenticatorCode(key, setupCode));
  await page.getByRole("button", { name: "Finish setting up" }).click();

  // Signed in as an applicant with 2-step: the documents step (slice 2.2.2, e2e/join-documents.spec.ts).
  await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeFocused({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Sign out for now" })).toBeVisible();
  await expect(page.getByText("Step 5 of 6")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // An applicant has no role: the admin console refuses them (and ends the session).
  await page.goto("/en/admin");
  await expect(page).toHaveURL(/\/en\/admin\/login\?reason=not-allowed$/, { timeout: 15_000 });

  // The code is spent: a second use (another visitor) is refused.
  const other = await browser.newPage({ extraHTTPHeaders: { "x-real-ip": testIp() } });
  await other.goto(`/en/join#code=${invite.code}`);
  await expect(errorLine(other)).toHaveText("This invite has already been used. If that wasn't you, contact SkillsPinas.");
  await other.close();
});

test("an invite revoked before the account is made: the new account is deleted and the captain is told", async ({ page }) => {
  const { invite, email } = await seedCaptainInvite();
  await openInvite(page, invite.code);
  // The admin revokes it while the captain chooses a password.
  await setInviteStatus(invite.code, "revoked");

  await passwordBox(page).fill(GOOD_PASSWORD);
  await page.getByRole("button", { name: "Create my account" }).click();

  await expect(errorLine(page)).toHaveText("This invite was cancelled. Ask the SkillsPinas admin if you think that's a mistake.", {
    timeout: 30_000,
  });
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeVisible();
  await expect.poll(() => clerkUserIds(email), { timeout: 15_000 }).toEqual([]);
  expect(await joinedApplication(invite.code)).toEqual({ invite_status: "revoked", application_status: null, display_name: null });
});

test("the password step has a way back: another code, and the first invite stays unused (slice 2.2.4)", async ({ page }) => {
  const { invite } = await seedCaptainInvite();
  await openInvite(page, invite.code);
  await passwordBox(page).fill(GOOD_PASSWORD);

  await page.getByRole("button", { name: "Use a different code" }).click();
  await expect(page.getByRole("textbox", { name: "Invite code" })).toHaveValue("");
  // Keyboard and screen-reader users land where they type the next code.
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeFocused();
  await expect(page.getByText("Step 1 of 6")).toBeVisible();
  // Nothing was made: the invite is still open, with no application.
  expect(await joinedApplication(invite.code)).toEqual({ invite_status: "sent", application_status: null, display_name: null });

  // The same code still works, and the password box starts empty.
  await page.getByRole("textbox", { name: "Invite code" }).fill(invite.code);
  await page.getByRole("button", { name: "Check invite" }).click();
  await expect(page.getByRole("heading", { name: "Your invite." })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
  await expect(passwordBox(page)).toHaveValue("");
});
