import { readFileSync } from "node:fs";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, removeTestAuthenticator, type TestAccount } from "./helpers/accounts";
import { authenticatorCode, backupCodeItems, completeFirstSignIn, expectStepFits, formAlert, nextAuthenticatorCode, readAuthenticatorKey } from "./helpers/admin-sign-in";

// Story 1.5 (#14), slice 1.5.1: "Lost my authenticator" on the admin recovery page
// (guidance only: no Clerk call), the link to it from the login's 2-step step, and
// what happens after another admin removes an admin's authenticator
// (docs/runbooks/admin-2fa-reset.md).

type Messages = {
  AdminLogin: { authenticatorSetUp: string; totp: { useBackup: string }; errors: { chooseWay: string; notAllowed: string } };
  AdminRecover: {
    tabs: { password: string; authenticator: string };
    lost: {
      how: { title: string; lead: string; backup: { label: string }; admin: { label: string }; submit: string };
      backup: { title: string; lead: string };
      admin: { title: string; lead: string; chip: string };
      go: string;
      again: string;
    };
  };
};
const messages = (locale: string) => JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as Messages;
// The page adds a coral full stop to a title that has no punctuation of its own.
const heading = (page: Page, title: string) => page.getByRole("heading", { name: /[?.!]$/.test(title) ? title : `${title}.`, exact: true });

for (const locale of ["en", "tl", "ceb"]) {
  test(`lost authenticator: both ways back in, in ${locale} (slice 1.5.1)`, async ({ page }) => {
    const m = messages(locale);
    const lost = m.AdminRecover.lost;
    await page.goto(`/${locale}/admin/recover?tab=authenticator`);

    // The second tab is the current one; the first leads to the password reset.
    const tabs = page.getByRole("navigation").filter({ has: page.getByRole("link", { name: m.AdminRecover.tabs.password }) });
    await expect(tabs.getByRole("link", { name: m.AdminRecover.tabs.authenticator })).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: m.AdminRecover.tabs.password })).toHaveAttribute("href", `/${locale}/admin/recover`);

    // 1. Choose a way: nothing chosen yet says so.
    await expect(heading(page, lost.how.title)).toBeVisible();
    await expect(page.getByText(lost.how.lead)).toBeVisible();
    await expectStepFits(page, lost.how.submit);
    await page.getByRole("button", { name: lost.how.submit }).click();
    await expect(formAlert(page)).toHaveText(m.AdminLogin.errors.chooseWay);

    // 2a. A backup code: how to log in with one, then back to the login.
    await page.getByRole("radio", { name: new RegExp(`^${lost.how.backup.label}`) }).check();
    await expect(formAlert(page)).toBeEmpty();
    await page.getByRole("button", { name: lost.how.submit }).click();
    await expect(heading(page, lost.backup.title)).toBeFocused();
    await expect(page.getByText(lost.backup.lead.replace("{button}", m.AdminLogin.totp.useBackup))).toBeVisible();
    await expect(page.getByText(lost.admin.chip)).toHaveCount(0);
    await expect(page.getByRole("link", { name: lost.go })).toHaveAttribute("href", `/${locale}/admin/login`);

    // 2b. Choose another way → ask another admin: the video-call check, and the chip.
    await page.getByRole("button", { name: lost.again }).click();
    await expect(heading(page, lost.how.title)).toBeFocused();
    await expect(page.getByRole("radio", { name: new RegExp(`^${lost.how.backup.label}`) })).not.toBeChecked();
    await page.getByRole("radio", { name: new RegExp(`^${lost.how.admin.label}`) }).check();
    await page.getByRole("button", { name: lost.how.submit }).click();
    await expect(heading(page, lost.admin.title)).toBeFocused();
    await expect(page.getByText(lost.admin.lead)).toBeVisible();
    await expect(page.getByText(lost.admin.chip, { exact: true })).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);

    await page.getByRole("link", { name: lost.go }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login$`));
  });
}

test("lost authenticator: a language switch keeps the tab and the page to return to (slice 1.5.1)", async ({ page }) => {
  await page.goto("/en/admin/recover?next=%2Fen%2Fadmin%2Fbarangays%3Fpage%3D2&tab=authenticator");
  await page.getByRole("link", { name: "Tagalog" }).click();
  // The return path in the address stays as it was; the page reads it in the new language.
  await expect(page).toHaveURL(/\/tl\/admin\/recover\?next=%2F(en|tl)%2Fadmin%2Fbarangays%3Fpage%3D2&tab=authenticator$/);
  await expect(page.getByRole("heading", { name: messages("tl").AdminRecover.lost.how.title })).toBeVisible();
  // "Back to log in" keeps the return path.
  await expect(page.getByRole("link", { name: "Bumalik sa log in" })).toHaveAttribute("href", "/tl/admin/login?next=%2Ftl%2Fadmin%2Fbarangays%3Fpage%3D2");
});

test("the focus ring is night on the white card and white on the sky (WCAG 2.2, 3:1)", async ({ page }) => {
  await page.goto("/en/admin/recover?tab=authenticator");
  const outline = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.outlineStyle} ${style.outlineColor}`;
    });
  await page.getByRole("radio").first().focus();
  // Keyboard focus, so :focus-visible applies.
  await page.keyboard.press("ArrowDown");
  expect(await outline("input[type=radio]:focus-visible")).toBe("solid rgb(11, 43, 54)");
  await page.getByRole("link", { name: "Tagalog" }).focus();
  await page.keyboard.press("Shift+Tab");
  expect(await outline("header a:focus-visible")).toBe("solid rgb(255, 255, 255)");
});

test.describe("lost authenticator with a real account", () => {
  let admin: TestAccount | undefined;

  // The first sign-in runs first, and the Clerk Backend API can be slow.
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("the login's 2-step step links to the tab (slice 1.5.1)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);

    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
    // The note is rich text (a link inside): "2-step" still never breaks at its hyphen (2.2.4 design check).
    const note = page.locator("p").filter({ has: page.getByRole("link", { name: "Lost your authenticator?" }) });
    await expect(note.locator("span.whitespace-nowrap", { hasText: /^2-step$/ })).toHaveCount(1);
    await page.getByRole("link", { name: "Lost your authenticator?" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/recover\?tab=authenticator$/);
    await expect(page.getByRole("heading", { name: "Lost your authenticator?" })).toBeVisible();
  });

  test("after another admin removes the authenticator: the open session ends, and the next sign-in sets it up again (slice 1.5.1)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    const first = await completeFirstSignIn(page, admin!);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();

    // Another admin removes A's authenticator (the runbook's dashboard step).
    await removeTestAuthenticator(admin!);

    // The session opened before still has a verified second factor, but requireRole()
    // sees no authenticator on the account: it ends the session and explains.
    await page.reload();
    await expect(page).toHaveURL(/\/en\/admin\/login\?reason=not-allowed$/);
    await expect(formAlert(page)).toHaveText("This account can't open the admin console.");
    // Signed out: the console sends you to the login ("Please sign in again" too, since
    // this browser had a session).
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin(&reason=expired)?$/);

    // Next sign-in on this browser, which Clerk already trusts (it confirmed the
    // emailed code at the first sign-in): the password leads straight to the
    // authenticator setup of the first sign-in, with no emailed code.
    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    const setupTitle = page.getByRole("heading", { name: "Set up your authenticator app." });
    await expect(setupTitle).toBeVisible();
    await expect(page.getByRole("heading", { name: "Check your email." })).toHaveCount(0);

    // Still no way into the console before setup is done.
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin(&reason=expired)?$/);
    await expect(setupTitle).toBeVisible();

    const secret = await readAuthenticatorKey(page);
    expect(secret).not.toBe(first.secret);
    const used = authenticatorCode(secret);
    await page.getByLabel("6-digit code from the app").fill(used);
    await page.getByRole("button", { name: "Turn on 2-step login" }).click();
    await expect(backupCodeItems(page)).not.toHaveCount(0);
    const codes = await backupCodeItems(page).allTextContents();
    expect(codes.some((c) => first.backupCodes.includes(c))).toBe(false);
    await page.getByLabel("I've saved these backup codes").check();
    await page.getByRole("button", { name: "Continue" }).click();

    // Clerk counts the setup as setting up, not as a 2-step sign-in (no emailed code
    // above either): the admin logs in once more with a code from the new
    // authenticator, never landing on "not allowed".
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin&reason=authenticator-set-up$/, { timeout: 15_000 });
    await expect(page.getByText("Your authenticator is set up. Log in again with a code from it.")).toBeVisible();
    await expect(formAlert(page)).toBeEmpty();
    // The message survives a language switch.
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page.getByText(messages("tl").AdminLogin.authenticatorSetUp)).toBeVisible();
    await page.getByRole("link", { name: "English" }).click();
    // The return path keeps the language it was last written in; the login reads it in English.
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2F(en|tl)%2Fadmin&reason=authenticator-set-up$/);
    await expect(page.getByText("Your authenticator is set up. Log in again with a code from it.")).toBeVisible();

    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
    await page.getByLabel("Code from your authenticator app").fill(await nextAuthenticatorCode(secret, used));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    // The most Clerk round trips of any test: allow the console time to load.
    await expect(page).toHaveURL(/\/en\/admin$/, { timeout: 15_000 });
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
  });
});
