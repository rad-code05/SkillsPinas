import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import * as OTPAuth from "otpauth";
import {
  backendSessionToken,
  createTestAdmin,
  createTestResident,
  deleteTestAccount,
  localStack,
  type TestAccount,
} from "./helpers/accounts";

// Story 1.3 (#12): an admin's first sign-in, against the real Clerk development
// instance (Test mode: the emailed code for "+clerk_test" addresses is 424242)
// and the local Supabase stack.

const EMAIL_TEST_CODE = "424242";

function authenticatorCode(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret.replace(/\s/g, "")), digits: 6, period: 30, algorithm: "SHA1" }).generate();
}

/**
 * A code from a newer 30-second window than `used`: Clerk refuses a code that
 * was already used, so a test that signs in twice waits for the next one.
 */
async function nextAuthenticatorCode(secret: string, used: string) {
  for (;;) {
    const code = authenticatorCode(secret);
    if (code !== used) return code;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

/** The shortest first sign-in (story 1.3), for tests about what comes after it. */
async function completeFirstSignIn(page: Page, account: TestAccount) {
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
  await page.getByLabel("I’ve saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
  return { secret, used };
}

async function readAuthenticatorKey(page: Page) {
  const key = page.locator("code").first();
  await expect(key).toHaveText(/^[A-Z2-7 ]{16,}$/);
  return (await key.textContent())!;
}

/** Each step fits the screen (no sideways scroll) and its main button is full height. */
async function expectStepFits(page: Page, button: string) {
  // Against the screen width set for the project: on a phone, the layout viewport
  // (window.innerWidth) grows to fit content that is too wide.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
  const box = await page.getByRole("button", { name: button, exact: true }).boundingBox();
  expect(box?.height ?? 0, `"${button}" button height`).toBeGreaterThanOrEqual(48);
}

/** Our form's error line (Next.js has its own, empty, role="alert" route announcer). */
const formAlert = (page: Page) => page.locator('form [role="alert"]');

/** Rows a token may read from user_roles, straight from the local PostgREST. */
async function rolesVisibleTo(token: string) {
  const { url } = localStack();
  const response = await fetch(`${url}/rest/v1/user_roles?select=user_id,role`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, Authorization: `Bearer ${token}` },
  });
  return { status: response.status, rows: response.ok ? ((await response.json()) as { user_id: string; role: string }[]) : [] };
}

test.describe("first admin sign-in", () => {
  let admin: TestAccount | undefined;
  let resident: TestAccount | undefined;

  // The hook shares the test's time, and the Clerk Backend API can be slow.
  test.describe.configure({ timeout: 90_000 });

  // Each account is kept as soon as it exists, so afterEach removes it even if
  // the other one fails.
  test.beforeEach(async () => {
    admin = undefined;
    resident = undefined;
    await Promise.all([createTestAdmin().then((a) => (admin = a)), createTestResident().then((r) => (resident = r))]);
  });

  test.afterEach(async () => {
    await Promise.all([deleteTestAccount(admin), deleteTestAccount(resident)]);
  });

  test("email code, authenticator setup and backup codes lead to the console", async ({ page }) => {
    await setupClerkTestingToken({ page });

    // Signed out: the console sends you to the login page.
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login$/);

    // 1. Email and password (a wrong password first: our own message, not Clerk's).
    await expectStepFits(page, "Continue");
    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill("wrong-password-123");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert(page)).toHaveText("Wrong email or password.");
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();

    // 2. New device (Clerk Device Trust): the emailed code.
    await expect(page.getByRole("heading", { name: "Check your email." })).toBeVisible();
    await expectStepFits(page, "Confirm");
    await page.getByLabel(/6-digit code sent to/).fill("000000");
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(formAlert(page)).toHaveText("That code is wrong or expired. Try again.");
    await page.getByLabel(/6-digit code sent to/).fill(EMAIL_TEST_CODE);
    await page.getByRole("button", { name: "Confirm" }).click();

    // 3. Authenticator setup: QR code and the typed key.
    await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeVisible();
    await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
    await readAuthenticatorKey(page);

    // A pending session (2-step not set up) can't open the console: back to setup.
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeVisible();
    const key = await readAuthenticatorKey(page);
    await expectStepFits(page, "Turn on 2-step login");
    // The code box starts empty (not the emailed code).
    await expect(page.getByLabel("6-digit code from the app")).toHaveValue("");

    // A pending session's token is no admin token for Supabase either.
    const pendingToken = await page.evaluate(() =>
      (window as unknown as { Clerk: { session: { getToken(): Promise<string | null> } | null } }).Clerk.session?.getToken() ?? null,
    );
    if (pendingToken) {
      const asPending = await rolesVisibleTo(pendingToken);
      expect(asPending.rows.map((r) => r.user_id)).not.toContain(resident!.userId);
    }

    await page.getByLabel("6-digit code from the app").fill(authenticatorCode(key));
    await page.getByRole("button", { name: "Turn on 2-step login" }).click();

    // 4. Backup codes: "I've saved these" is required.
    await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeVisible();
    // Clerk ends the setup task as soon as the code is accepted; the page must not
    // jump to the console before the admin has saved the codes (bug found on 430 px).
    await page.waitForTimeout(2_000);
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    const codeItems = page.getByRole("listitem").filter({ hasText: /^[a-z0-9-]{6,}$/i });
    await expect(codeItems).not.toHaveCount(0);
    const firstCodes = await codeItems.allTextContents();
    await expectStepFits(page, "Continue");

    // A reload before confirming keeps the admin on this step with a new set
    // (Clerk shows codes only once; the old set is replaced).
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await expect(page.getByRole("heading", { name: "Save your backup codes." })).toBeVisible();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    await expect(codeItems).not.toHaveCount(0);
    expect(await codeItems.allTextContents()).not.toEqual(firstCodes);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(formAlert(page)).toHaveText("Tick the box to confirm you’ve saved your backup codes.");
    await page.getByLabel("I’ve saved these backup codes").check();
    await page.getByRole("button", { name: "Continue" }).click();

    // 5. The console.
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByRole("heading", { name: "Signed in." })).toBeVisible();
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
    await expect(page.getByText("Admin · 2-step verified")).toBeVisible();

    // Supabase trusts this Clerk session: the admin's token reads every role row.
    const token = await page.evaluate(() => (window as unknown as { Clerk: { session: { getToken(): Promise<string> } } }).Clerk.session.getToken());
    const asAdmin = await rolesVisibleTo(token);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.rows.map((r) => r.user_id)).toEqual(expect.arrayContaining([admin!.userId, resident!.userId]));

    // Sign out → login page; the console is closed again.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
  });

  test("returning admin: password, then the authenticator code, then the console (story 1.4.0)", async ({ page }) => {
    await setupClerkTestingToken({ page });
    const { secret, used } = await completeFirstSignIn(page, admin!);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);

    // The everyday flow has 3 steps.
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
    await page.getByLabel("Work email").fill(admin!.email);
    await page.getByLabel("Password").fill(admin!.password);
    await page.getByRole("button", { name: "Continue" }).click();

    // A known device and 2-step on: no emailed code, straight to the authenticator.
    await expect(page.getByRole("heading", { name: "Enter your authenticator code." })).toBeVisible();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expectStepFits(page, "Sign in");
    const codeBox = page.getByLabel("Code from your authenticator app");
    await expect(codeBox).toHaveAttribute("inputmode", "numeric");
    await expect(codeBox).toHaveAttribute("autocomplete", "one-time-code");

    await codeBox.fill("000000");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText("That code is wrong or expired. Try again.");

    await codeBox.fill(await nextAuthenticatorCode(secret, used));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
  });

  test("Supabase: a non-admin Clerk token reads only its own rows; a forged token is refused", async () => {
    const asResident = await rolesVisibleTo(await backendSessionToken(resident!.externalId));
    expect(asResident.status).toBe(200);
    expect(asResident.rows).toEqual([{ user_id: resident!.userId, role: "resident" }]);

    // Signed with a key that isn't Clerk's: PostgREST rejects it outright.
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: admin!.externalId, role: "authenticated", fva: [0, 0], exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
    const forged = `${header}.${payload}.${Buffer.from("not-a-real-signature").toString("base64url")}`;
    expect((await rolesVisibleTo(forged)).status).toBe(401);
  });
});

test("admin pages are never indexed and never cached", async ({ request }) => {
  const response = await request.get("/en/admin/login");
  expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect(response.headers()["cache-control"]).toMatch(/no-store/);
  expect(await response.text()).toContain('<meta name="robots" content="noindex, nofollow"');

  // The console too, even when it only sends a signed-out visitor away.
  const console = await request.get("/en/admin", { maxRedirects: 0 });
  expect(console.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect(console.headers()["cache-control"]).toMatch(/no-store/);
});
