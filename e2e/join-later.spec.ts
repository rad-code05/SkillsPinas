import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { captainTestEmail, createTestAdmin, deleteClerkUsers, deleteTestAccount, localStack, type TestAccount } from "./helpers/accounts";
import { authenticatorCode, backupCodeItems, completeFirstSignIn, expectUrlAfterClerk, readAuthenticatorKey } from "./helpers/admin-sign-in";
import { deleteApplicationFiles, deleteSeededInvite, joinedApplication, seedInvite, testIp, type SeededInvite } from "./helpers/invites";
import { joinPassword, joinToDocuments, passEmailCheckIfAsked, signInWithAuthenticator, type JoinedAccount } from "./helpers/join";

// Slice 2.2.3 (story 2.2, #45): coming back to the join. An account whose invite
// claim never ran, a reload during 2-step setup (authenticator, backup codes), a
// signed-in admin opening an invite, and a session that ends mid-upload. One size
// is enough for these edge cases (the send's own e2e runs at all three).

test.describe.configure({ timeout: 300_000 });
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "edge cases: desktop only");

const made: { invite: SeededInvite; email: string }[] = [];
let admin: TestAccount | undefined;
test.afterEach(async () => {
  for (const { invite, email } of made.splice(0)) {
    try {
      await deleteApplicationFiles(invite.code, localStack());
      await deleteSeededInvite(invite);
    } finally {
      await deleteClerkUsers(email);
    }
  }
  await deleteTestAccount(admin);
  admin = undefined;
});

async function seedCaptainInvite() {
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  made.push({ invite, email });
  return { invite, email };
}

const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);
const documentsHeading = (page: Page) => page.getByRole("heading", { name: "Show you're the captain." });

/** The sign-in page's authenticator setup and backup codes; returns the new key and its last code. */
async function setUpAuthenticatorOnSignIn(page: Page): Promise<{ key: string; lastCode: string }> {
  await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeVisible({ timeout: 30_000 });
  const key = await readAuthenticatorKey(page);
  const code = authenticatorCode(key);
  await page.getByLabel("6-digit code from the app").fill(code);
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();
  await finishBackupCodes(page);
  return { key, lastCode: code };
}

async function finishBackupCodes(page: Page) {
  await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeVisible({ timeout: 30_000 });
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
}

/** After setting up on the sign-in page: once more with a code from the new app, then the documents. */
async function signInAgainToDocuments(page: Page, email: string, account: JoinedAccount) {
  await expect(page.getByText("Your authenticator is set up. Log in again with a code from it.")).toBeVisible({ timeout: 30_000 });
  await signInWithAuthenticator(page, email, account);
  await expect(page).toHaveURL(/\/en\/join$/, { timeout: 30_000 });
  await expect(documentsHeading(page)).toBeVisible({ timeout: 30_000 });
}

test("an account whose claim never ran links its invite with the code at sign-in, then finishes", async ({ page, browser }, info) => {
  desktopOnly(info);
  const { invite, email } = await seedCaptainInvite();
  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${invite.code}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
  // The browser loses the network right after Clerk makes the account: the claim never arrives.
  await page.route("**/en/join", (route) => (route.request().method() === "POST" ? route.abort("internetdisconnected") : route.continue()));
  const password = joinPassword();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("Something went wrong", { timeout: 30_000 });
  expect((await joinedApplication(invite.code))?.invite_status).not.toBe("used");
  await page.close();

  // Another day, another browser: the sign-in asks for the invite code once.
  const later = await browser.newContext({ baseURL: info.project.use.baseURL });
  const again = await later.newPage();
  await setupClerkTestingToken({ page: again });
  await again.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await again.goto("/en/sign-in");
  await again.getByLabel("Email", { exact: true }).fill(email);
  await again.getByLabel("Password", { exact: true }).fill(password);
  await again.getByRole("button", { name: "Continue" }).click();
  await passEmailCheckIfAsked(again);
  await expect(again.getByRole("heading", { name: "Enter your invite code." })).toBeVisible({ timeout: 30_000 });

  // A typo is just "wrong" (the account is kept), then the right code links it.
  await again.getByRole("textbox", { name: "Invite code" }).fill("SP-WRONG-0000");
  await again.getByRole("button", { name: "Link my invite" }).click();
  await expect(again.locator("main [role=alert]")).toContainText("That code is wrong.");
  await again.getByRole("textbox", { name: "Invite code" }).fill(invite.code);
  await again.getByRole("button", { name: "Link my invite" }).click();
  await setUpAuthenticatorOnSignIn(again);
  expect((await joinedApplication(invite.code))?.invite_status).toBe("used");
  // A sign-in with the password counts as 2-step once the app is set up: straight on.
  await expect(again).toHaveURL(/\/en\/join$/, { timeout: 30_000 });
  await expect(documentsHeading(again)).toBeVisible({ timeout: 30_000 });
  await later.close();
});

test("a reload while setting up the authenticator: Finish setting up on the sign-in page", async ({ page }, info) => {
  desktopOnly(info);
  const { invite, email } = await seedCaptainInvite();
  // Leaving asks first ("beforeunload"); the captain says leave.
  page.on("dialog", (dialog) => void dialog.accept());
  const { password } = await joinToDocuments(page, invite.code, "authenticator");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Finish setting up your sign-in." })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Finish setting up" }).click();
  const { key, lastCode } = await setUpAuthenticatorOnSignIn(page);
  await signInAgainToDocuments(page, email, { password, key, lastCode });
});

test("a reload on the backup codes: the sign-in page makes a new set before going on", async ({ page }, info) => {
  desktopOnly(info);
  const { invite, email } = await seedCaptainInvite();
  page.on("dialog", (dialog) => void dialog.accept());
  const account = await joinToDocuments(page, invite.code, "backup");
  const first = await backupCodeItems(page).allTextContents();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Finish setting up your sign-in." })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Finish setting up" }).click();
  // Clerk makes backup codes only after a 2-step sign-in: that first, then a new set.
  await expect(page.getByText("Your authenticator is set up. Log in again with a code from it.")).toBeVisible({ timeout: 30_000 });
  await signInWithAuthenticator(page, email, account);
  await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeVisible({ timeout: 30_000 });
  await expect(backupCodeItems(page)).not.toHaveCount(0);
  expect(await backupCodeItems(page).allTextContents()).not.toEqual(first);
  await page.getByLabel("I've saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/join$/, { timeout: 30_000 });
  await expect(documentsHeading(page)).toBeVisible({ timeout: 30_000 });
});

test("a signed-in admin opening an invite is told it's another account, and can sign out to use it", async ({ page }, info) => {
  desktopOnly(info);
  const { invite } = await seedCaptainInvite();
  admin = await createTestAdmin();
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin);
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${invite.code}`);
  await expect(page.getByRole("heading", { name: "You're signed in with another account." })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Sign out" }).click();
  // Back on the join, signed out, and the email's link still works.
  await expect(page.getByRole("heading", { name: "Your invite." })).toBeVisible({ timeout: 30_000 });
});

// Decision 2026-12-20: admins at /sign-in (and on the captain's pages) are refused
// and signed out (2.2.3 review: the rule had no e2e).
test("an admin is refused on My application and at the general sign-in, and signed out", async ({ page }, info) => {
  desktopOnly(info);
  admin = await createTestAdmin();
  await setupClerkTestingToken({ page });
  const { secret, used } = await completeFirstSignIn(page, admin);
  const refused = page.getByRole("alert").filter({ hasText: "This account can't sign in here." });

  // Already signed in, arriving on a captain's page.
  await page.goto("/en/captain/application");
  await expectUrlAfterClerk(page, /\/en\/sign-in\?reason=not-allowed$/);
  await expect(refused).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();

  // Signing in on the general page with the admin's own password and authenticator.
  await signInWithAuthenticator(page, admin.email, { password: admin.password, key: secret, lastCode: used });
  await expect(refused).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  // Signed out for real: the console sends the browser to its login.
  await page.goto("/en/admin");
  await expectUrlAfterClerk(page, /\/en\/admin\/login/);
});

test("signed out in another tab mid-way: uploads stop and the page offers Sign in again", async ({ page, context }, info) => {
  desktopOnly(info);
  const { invite } = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);
  const other = await context.newPage();
  await other.goto("/en/join");
  // Clerk may reload the new tab once (its handshake): wait for the page itself.
  await expect(documentsHeading(other)).toBeVisible({ timeout: 30_000 });
  await other.waitForFunction(() => Boolean((window as { Clerk?: { loaded?: boolean } }).Clerk?.loaded), undefined, { timeout: 30_000 });
  // Clerk's sign-out navigates the tab away: start it, then wait for that.
  await other.evaluate(() => {
    void (window as unknown as { Clerk: { signOut: () => Promise<void> } }).Clerk.signOut();
  });
  await other.waitForURL((url) => !url.pathname.endsWith("/join"), { timeout: 30_000 });
  await other.close();

  await page.getByLabel("Upload Government ID").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  const notice = page.locator("main [role=alert]").filter({ hasText: "You're signed out" });
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/en/sign-in");
  await expect(page.getByRole("button", { name: "Send for checking" })).toHaveCount(0);
});
