import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { activeSessionCount, captainTestEmail, clerkUserIds, deleteClerkUsers, localStack, passwordIsValid, removeTestAuthenticator } from "./helpers/accounts";
import { EMAIL_TEST_CODE, expectStepFits, expectUrlAfterClerk, formAlert, nextAuthenticatorCode } from "./helpers/admin-sign-in";
import { deleteApplicationFiles, deleteSeededInvite, seedInvite, type SeededInvite } from "./helpers/invites";
import { expireSecondFactorAttempt } from "./helpers/clerk-fapi";
import { joinPassword, joinToDocuments, passEmailCheckIfAsked } from "./helpers/join";

// Slice 2.2.6 (#59): "Forgot?" on the general sign-in, for captains. The admin's
// reset flow (RecoverFlow) with the sign-in's texts: email → emailed code (424242
// for "+clerk_test" addresses) → new password → the authenticator code is still
// required → "You're back in" → Continue, which goes through /sign-in to where the
// captain left off. Also gaps from slice 1.5.0's review, on this page: a 2-step
// attempt that runs out (the reset starts again: Clerk applies a new password only
// when the second factor is accepted) and coming back to the reset after leaving it.
//
// No reloads after "Forgot?": a captain arrives by client navigation, so Next keeps
// the sign-in alive but hidden (Cache Components) and shows it again on Continue;
// the tests take that path too. Fields are found among the visible ones only.

test.describe.configure({ timeout: 300_000 });
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "edge cases: desktop only");

const title = (page: Page, name: string) => page.getByRole("heading", { name });
/** A field on the page shown (hidden pages kept by Next have their own). */
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });
const alert = (page: Page) => formAlert(page).filter({ visible: true });

const made: { invite: SeededInvite; email: string }[] = [];
test.afterEach(async () => {
  for (const { invite, email } of made.splice(0)) {
    try {
      await deleteApplicationFiles(invite.code, localStack());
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

/** "Forgot?" on /sign-in, by keyboard order: it sits beside the label but after the field. */
async function openForgot(page: Page) {
  await page.goto("/en/sign-in");
  await expect(title(page, "Welcome back.")).toBeVisible({ timeout: 30_000 });
  await field(page, "Password").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Forgot?" })).toBeFocused();
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(title(page, "Reset your password.")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/sign-in\/recover$/);
}

/** The reset up to the saved password; returns it. */
async function resetPassword(page: Page, email: string): Promise<string> {
  await field(page, "Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();
  await field(page, "6-digit code").fill(EMAIL_TEST_CODE);
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(title(page, "Choose a new password.")).toBeVisible();
  const password = joinPassword();
  await field(page, "New password (15 or more characters)").fill(password);
  await page.getByRole("button", { name: "Save password" }).click();
  return password;
}

/** A second browser, signed out: the device the captain forgot the password on. */
async function otherDevice(browser: import("@playwright/test").Browser, info: TestInfo) {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL });
  const page = await context.newPage();
  await setupClerkTestingToken({ page });
  return { context, page };
}

test("a captain's Forgot?: emailed code, new password, authenticator code, then back to the join (slice 2.2.6)", async ({ page, browser }, testInfo) => {
  const { invite, email } = await seedCaptainInvite();
  const joined = await joinToDocuments(page, invite.code);
  const [externalId] = await clerkUserIds(email);

  const { context, page: other } = await otherDevice(browser, testInfo);
  try {
    await openForgot(other);
    await expect(other.getByText("Account recovery")).toBeVisible();
    await expect(other.getByText("Step 1 of 5")).toBeVisible();
    await expectStepFits(other, "Send code");
    await other.getByRole("button", { name: "Send code" }).click();
    await expect(alert(other)).toHaveText("Enter your email.");

    await field(other, "Email").fill(email);
    await other.getByRole("button", { name: "Send code" }).click();
    // The same words whether or not the account exists.
    await expect(title(other, "Enter the code.")).toBeFocused();
    await expect(other.getByText(`If ${email} has a SkillsPinas account, we sent it a code. Check your inbox.`)).toBeVisible();
    await expectStepFits(other, "Confirm");
    await field(other, "6-digit code").fill(EMAIL_TEST_CODE);
    await other.getByRole("button", { name: "Confirm" }).click();

    await expect(title(other, "Choose a new password.")).toBeVisible();
    await expectStepFits(other, "Save password");
    await field(other, "New password (15 or more characters)").fill(joinPassword());
    await other.getByRole("button", { name: "Save password" }).click();

    // The authenticator code is still required: a new password alone never opens the account.
    await expect(title(other, "Enter your authenticator code.")).toBeVisible({ timeout: 30_000 });
    await expect(other.getByText("2-step login stays on: your new password takes effect once you enter a code from your authenticator app.")).toBeVisible();
    await expect(other.getByText("Step 4 of 5")).toBeVisible();
    await expect(other.getByRole("link", { name: "Back to sign in" })).toBeVisible();
    await expectStepFits(other, "Sign in");
    await field(other, "Code from your authenticator app").fill(await nextAuthenticatorCode(joined.key, joined.lastCode));
    await other.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(title(other, "You're back in.")).toBeVisible({ timeout: 30_000 });
    await expect(other.getByText("Signed in · 2-step verified")).toBeVisible();
    await expect(other.getByText("Step 5 of 5")).toBeVisible();
    // The join's session on the first device was signed out: only this one is left.
    await expect.poll(() => activeSessionCount(externalId!), { timeout: 30_000 }).toBe(1);
    // Continue: through the (hidden, shown again) /sign-in, on to where the captain
    // left off (the documents step).
    await other.getByRole("button", { name: "Continue" }).click();
    await expectUrlAfterClerk(other, /\/en\/join$/);
    await expect(title(other, "Show you're the captain.")).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("a reset whose 2-step attempt runs out starts again; then, as in the runbook, a removed authenticator is set up again (slice 2.2.6, gap from 1.5.0)", async ({ page, browser }, testInfo) => {
  desktopOnly(testInfo);
  const { invite, email } = await seedCaptainInvite();
  const joined = await joinToDocuments(page, invite.code);
  const [externalId] = await clerkUserIds(email);

  const { context, page: other } = await otherDevice(browser, testInfo);
  try {
    await openForgot(other);
    const password = await resetPassword(other, email);
    await expect(title(other, "Enter your authenticator code.")).toBeVisible({ timeout: 30_000 });
    // Clerk applies the new password only when the second factor is accepted.
    expect(await passwordIsValid(externalId!, password)).toBe(false);

    // Clerk answers the code with "expired" (the attempt ran out): start again.
    await expireSecondFactorAttempt(other);
    await field(other, "Code from your authenticator app").fill("123456");
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(title(other, "Reset your password.")).toBeFocused();
    await expect(alert(other)).toHaveText("This took too long. Enter your email again.");
    await expect(other).toHaveURL(/\/en\/sign-in\/recover$/);
    expect(await passwordIsValid(externalId!, joined.password)).toBe(true);
    await other.unrouteAll({ behavior: "ignoreErrors" });

    // Runbook admin-2fa-reset.md, a captain: an admin removes the authenticator; the
    // captain signs in and sets up a new one.
    await removeTestAuthenticator({ externalId: externalId! });
    await other.getByRole("link", { name: "Back to sign in" }).click();
    await expect(title(other, "Welcome back.")).toBeVisible();
    await field(other, "Email").fill(email);
    await field(other, "Password").fill(joined.password);
    await other.getByRole("button", { name: "Continue" }).click();
    await passEmailCheckIfAsked(other);
    await expect(title(other, "Set up your authenticator app.")).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("a reset for an account without 2-step yet goes on to the sign-in's authenticator setup (slice 2.2.6)", async ({ page, browser }, testInfo) => {
  desktopOnly(testInfo);
  // A captain who stopped before setting up the authenticator. Clerk finishes the
  // reset into a session that must set up 2-step, and goes to the sign-in's setup
  // step itself (its task URL; decision 2026-12-22).
  const { invite, email } = await seedCaptainInvite();
  await joinToDocuments(page, invite.code, "authenticator");

  const { context, page: other } = await otherDevice(browser, testInfo);
  try {
    await openForgot(other);
    await resetPassword(other, email);
    await expectUrlAfterClerk(other, /\/en\/sign-in$/);
    await expect(title(other, "Set up your authenticator app.")).toBeVisible({ timeout: 30_000 });
    // Signed in already: no password to type again.
    await expect(field(other, "6-digit code from the app")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("coming back to the reset after leaving it starts again at step 1 (slice 2.2.6, gap from 1.5.0)", async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  await setupClerkTestingToken({ page });
  await openForgot(page);
  await field(page, "Email").fill(captainTestEmail());
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();

  // Leave by the page's own link: Next keeps the reset alive but hidden.
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await expect(title(page, "Welcome back.")).toBeVisible();

  // Back again by "Forgot?": step 1, nothing kept.
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(title(page, "Reset your password.")).toBeVisible();
  await expect(page.getByText("Step 1 of 5")).toBeVisible();
  await expect(field(page, "Email")).toHaveValue("");

  // And by the browser's Back button, after moving on to the code step again.
  await field(page, "Email").fill(captainTestEmail());
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(title(page, "Enter the code.")).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/en\/sign-in\/recover$/);
  await expect(title(page, "Reset your password.")).toBeVisible();
  await expect(page.getByText("Step 1 of 5")).toBeVisible();
});

test("the captain's reset and lost-authenticator pages in Tagalog and Bisaya (slice 2.2.6)", async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  await setupClerkTestingToken({ page });
  await page.goto("/tl/sign-in");
  await page.getByRole("link", { name: "Nakalimutan?" }).click();
  await expect(title(page, "I-reset ang password mo.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Pagbawi ng account")).toBeVisible();
  await expectStepFits(page, "Ipadala ang code");

  // The second tab tells a captain to contact SkillsPinas.
  await page.getByRole("link", { name: "Nawala ang authenticator" }).click();
  await expect(page).toHaveURL(/\/tl\/sign-in\/recover\?tab=authenticator$/);
  await page.getByLabel("Makipag-ugnayan sa SkillsPinas").check();
  await page.getByRole("button", { name: "Magpatuloy" }).click();
  await expect(title(page, "Makipag-ugnayan sa SkillsPinas.")).toBeVisible();

  await page.goto("/ceb/sign-in/recover?tab=authenticator");
  await expect(title(page, "Nawala ba ang imong authenticator?")).toBeVisible();
  await expect(page.getByText("Kontaka ang SkillsPinas", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Balik sa sign in" }).click();
  await expect(page).toHaveURL(/\/ceb\/sign-in$/);
});

for (const [from, forgot] of [
  ["/en/sign-in", "Forgot?"],
  ["/tl/sign-in", "Nakalimutan?"],
  ["/en/admin/login", "Forgot?"],
] as const) {
  test(`"Forgot?" never covers the password field on ${from} (slice 2.2.6 design check)`, async ({ page }) => {
    await setupClerkTestingToken({ page });
    await page.goto(from);
    const link = page.getByRole("link", { name: forgot });
    const password = field(page, "Password");
    const email = page.locator("input[autocomplete='email'], input[type='email']").filter({ visible: true }).first();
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
