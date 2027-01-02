import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, createTestHelpdesk, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn, expectUrlAfterClerk, nextAuthenticatorCode } from "./helpers/admin-sign-in";

// Story P.2 (#77), slice P.2.0: a helpdesk member signs in at the admin login and
// lands on Helpdesk home with the helpdesk bar; admin pages send them back there
// (signed in); an admin may open Helpdesk home too, under the admin bar.

const isPhone = (page: Page) => page.viewportSize()!.width <= 480;

/** No sideways scroll at this screen width. */
async function expectFits(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
}

/**
 * The helpdesk bar: no sections yet (Queue and Workers come in P.4). Phones: logo on
 * row 1, languages + Sign out on row 2 with Sign out at the right edge, so a long
 * "Sign out" never wraps under the logo (the canvas's 360 px problem). Wider: one row.
 */
async function expectHelpdeskBarRows(page: Page) {
  const bar = page.getByRole("banner");
  const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;
  const logo = await box(bar.getByRole("link").first());
  const langs = await box(bar.getByRole("navigation").last());
  const signOut = await box(bar.getByRole("button"));
  const middle = (b: typeof logo) => b.y + b.height / 2;
  await expect(bar.getByRole("navigation")).toHaveCount(1); // languages only
  expect(Math.abs(middle(langs) - middle(signOut)), "languages and Sign out share a row").toBeLessThan(4);
  if (isPhone(page) || page.viewportSize()!.width < 1024) {
    expect(langs.y, "languages under the logo").toBeGreaterThanOrEqual(logo.y + logo.height);
    expect(page.viewportSize()!.width - (signOut.x + signOut.width), "Sign out at the right edge").toBeLessThanOrEqual(24);
  } else {
    expect(Math.abs(middle(logo) - middle(langs)), "one row on wide screens").toBeLessThan(4);
    // With no sections the languages + Sign out still sit at the right edge (design check).
    expect(page.viewportSize()!.width - (signOut.x + signOut.width), "Sign out at the right edge").toBeLessThanOrEqual(32);
  }
}

test.describe("helpdesk home", () => {
  test.describe.configure({ timeout: 120_000 });
  let helpdesk: TestAccount | undefined;
  let admin: TestAccount | undefined;

  test.afterEach(async () => {
    await deleteTestAccount(helpdesk);
    await deleteTestAccount(admin);
    helpdesk = admin = undefined;
  });

  test("a helpdesk member lands on Helpdesk home; admin pages send them back there", async ({ page }) => {
    helpdesk = await createTestHelpdesk();
    await setupClerkTestingToken({ page });
    const { secret, used } = await completeFirstSignIn(page, helpdesk, /\/en\/helpdesk$/);

    await expect(page.getByRole("heading", { name: "Helpdesk.", level: 1 })).toBeVisible();
    await expect(page.getByText("Signed in as E2E Helpdesk.")).toBeVisible();
    await expect(page.getByText("Helpdesk · 2-step verified")).toBeVisible();
    await expect(page.getByRole("heading", { name: "No workers to check" })).toBeVisible();
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("link", { name: "skillspinas. Helpdesk home" })).toHaveAttribute("href", "/en/helpdesk");
    await expect(bar.getByText("Helpdesk", { exact: true })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Barangays" })).toHaveCount(0);
    await expectHelpdeskBarRows(page);
    await expectFits(page);

    // Tagalog keeps the page and the rows (longer "Mag-sign out").
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page).toHaveURL(/\/tl\/helpdesk$/);
    await expect(page.getByRole("heading", { name: "Walang manggagawang susuriin" })).toBeVisible();
    await expectHelpdeskBarRows(page);
    await expectFits(page);

    // Admin pages refuse them by sending them home, still signed in.
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/helpdesk$/);
    await page.goto("/en/admin/barangays?page=2");
    await expect(page).toHaveURL(/\/en\/helpdesk$/);
    await expect(page.getByText("Signed in as E2E Helpdesk.")).toBeVisible();

    // Sign out → the admin login. Asked back to an admin page, the sign-in goes home.
    const signOut = page.getByRole("button", { name: "Sign out" });
    await expect(signOut).toBeEnabled();
    await signOut.click();
    await expectUrlAfterClerk(page, /\/en\/admin\/login$/);
    await page.goto("/en/admin/barangays");
    await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin%2Fbarangays$/);
    await page.getByLabel("Work email").fill(helpdesk.email);
    await page.getByLabel("Password").fill(helpdesk.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Code from your authenticator app").fill(await nextAuthenticatorCode(secret, used));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expectUrlAfterClerk(page, /\/en\/helpdesk$/);
    await expect(page.getByText("Signed in as E2E Helpdesk.")).toBeVisible();
  });

  test("an admin opens Helpdesk home under the admin bar; signed out, it asks for the login", async ({ page }) => {
    await page.goto("/ceb/helpdesk");
    await expect(page).toHaveURL(/\/ceb\/admin\/login\?next=%2Fceb%2Fhelpdesk$/);

    admin = await createTestAdmin();
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin);
    await page.goto("/en/helpdesk");
    await expect(page.getByRole("heading", { name: "Helpdesk.", level: 1 })).toBeVisible();
    await expect(page.getByText("Admin · 2-step verified")).toBeVisible();
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("link", { name: "skillspinas. Admin console" })).toHaveAttribute("href", "/en/admin");
    await expect(bar.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Barangays" })).toBeVisible();
    await expectFits(page);

    // The admin bar at a tablet's 768 px uses the phone rows (it breaks at 1024 px,
    // user 2026-12-18): logo, then languages + Sign out, then the sections. No e2e
    // project is 768 wide, so the check sets the size here once (follow-up from P.1.1).
    if (test.info().project.name === "desktop") {
      await page.setViewportSize({ width: 768, height: 1024 });
      const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;
      const logo = await box(bar.getByRole("link").first());
      const sections = await box(bar.getByRole("navigation", { name: "Admin" }));
      const langs = await box(bar.getByRole("navigation").last());
      const signOut = await box(bar.getByRole("button"));
      expect(langs.y, "languages under the logo").toBeGreaterThanOrEqual(logo.y + logo.height);
      expect(Math.abs(langs.y + langs.height / 2 - (signOut.y + signOut.height / 2)), "languages and Sign out share a row").toBeLessThan(4);
      expect(sections.y, "sections under languages and Sign out").toBeGreaterThanOrEqual(signOut.y + signOut.height);
      await expectFits(page);
    }
  });
});
