import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, removeTestAdminRole, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn, formAlert } from "./helpers/admin-sign-in";

// Slice 1.6.0 (story 1.6, #15): the admin console home and the barangay list,
// 50 per page, from the local stack's PSGC data (335 barangays in Surigao del Norte).
// The deep link from signed out (`?next=`) is tested in admin-sign-in.spec.ts.

const isPhone = (page: Page) => page.viewportSize()!.width <= 480;

/** No sideways scroll at this screen width. */
async function expectFits(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
}

test.describe("admin barangay list", () => {
  let admin: TestAccount | undefined;
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("console home → list, pages, language switch, bad page numbers", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);

    // AdminHome: the console card, the Barangays card and the admin bar.
    await expect(page.getByRole("heading", { name: "Admin console." })).toBeVisible();
    await expect(page.getByText("Signed in as E2E Admin.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Coming next" })).toBeVisible();
    const adminNav = page.getByRole("navigation", { name: "Admin" });
    await expect(adminNav.getByRole("link", { name: "Barangays" })).not.toHaveAttribute("aria-current");
    await expectFits(page);
    await page.getByRole("link", { name: /Barangays.*Open the list/ }).click();

    // Page 1 of 7.
    await expect(page).toHaveURL(/\/en\/admin\/barangays$/);
    await expect(page.getByRole("heading", { name: "Barangays.", level: 1 })).toBeVisible();
    await expect(adminNav.getByRole("link", { name: "Barangays" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Showing 1–50 of 335 barangays")).toBeVisible();
    await expect(page.getByText("Source: Philippine Statistics Authority, PSGC as of 30 September 2026.")).toBeVisible();
    const pages = page.getByRole("navigation", { name: "Pages" });
    if (isPhone(page)) {
      // Cards, and "Page X of Y" instead of numbers.
      await expect(page.getByRole("list", { name: "Barangays, page 1 of 7" }).getByRole("listitem")).toHaveCount(50);
      await expect(page.getByRole("table")).toBeHidden();
      await expect(pages.getByText("Page 1 of 7")).toBeVisible();
    } else {
      const table = page.getByRole("table", { name: "Barangays, page 1 of 7" });
      await expect(table.getByRole("row")).toHaveCount(51); // header + 50
      await expect(table.getByRole("row").nth(1)).toHaveText(/Abad Santos\s*Santa Monica\s*Surigao del Norte/);
      await expect(pages.getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
      await expect(pages.getByRole("link", { name: "Page 7" })).toBeVisible();
    }
    await expect(pages.getByText("Previous")).toHaveAttribute("aria-disabled", "true");
    await expectFits(page);

    // Next → page 2, in the address.
    await pages.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/barangays\?page=2$/);
    await expect(page.getByText("Showing 51–100 of 335 barangays")).toBeVisible();

    // The language switch keeps the page.
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page).toHaveURL(/\/tl\/admin\/barangays\?page=2$/);
    await expect(page.getByText("Ipinapakita ang 51–100 sa 335 na barangay")).toBeVisible();
    await expectFits(page);

    // The last page has 35.
    await page.goto("/en/admin/barangays?page=7");
    await expect(page.getByText("Showing 301–335 of 335 barangays")).toBeVisible();
    await expect(pages.getByText("Next")).toHaveAttribute("aria-disabled", "true");

    // A page number that isn't one shows page 1; a page past the end goes back to page 1.
    await page.goto("/en/admin/barangays?page=abc");
    await expect(page.getByText("Showing 1–50 of 335 barangays")).toBeVisible();
    await page.goto("/en/admin/barangays?page=99");
    await expect(page).toHaveURL(/\/en\/admin\/barangays$/);
    await expect(page.getByText("Showing 1–50 of 335 barangays")).toBeVisible();

    // Home from the bar.
    await page.getByRole("link", { name: "Admin console" }).click();
    await expect(page).toHaveURL(/\/en\/admin$/);
  });

  test("an admin who lost the role is signed out with a message", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await removeTestAdminRole(admin!);

    await page.goto("/en/admin/barangays");
    await expect(page).toHaveURL(/\/en\/admin\/login\?reason=not-allowed$/);
    await expect(formAlert(page)).toHaveText("This account can’t open the admin console.");
    await expect(page.getByText("Showing")).toHaveCount(0);
  });
});
