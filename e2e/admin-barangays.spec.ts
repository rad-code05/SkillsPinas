import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, removeTestAdminRole, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn, formAlert } from "./helpers/admin-sign-in";
import { deleteSeededInvite, seedInvite, type SeededInvite } from "./helpers/invites";

// Story 1.6 (#15): the admin console home and the barangay list, 50 per page, with
// filters and search in the address (slice 1.6.1), from the local stack's PSGC data (335 barangays in Surigao del Norte, plus the test barangay Masagana-Test in Bukidnon: 336).
// The deep link from signed out (`?next=`) is tested in admin-sign-in.spec.ts.

const isPhone = (page: Page) => page.viewportSize()!.width <= 480;

/**
 * The admin bar's rows (canvas 1797424318-7d09). Phones: logo on row 1, languages +
 * Sign out on row 2 (Sign out at the right edge), sections on row 3. Wider: one row.
 */
async function expectAdminBarRows(page: Page) {
  const bar = page.getByRole("banner");
  const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;
  // By position, not name: this also runs on the Tagalog page.
  const logo = await box(bar.getByRole("link").first());
  const sections = await box(bar.getByRole("navigation").first());
  const langs = await box(bar.getByRole("navigation").last());
  const signOut = await box(bar.getByRole("button"));
  const middle = (b: typeof logo) => b.y + b.height / 2;

  expect(Math.abs(middle(langs) - middle(signOut)), "languages and Sign out share a row").toBeLessThan(4);
  if (isPhone(page)) {
    expect(langs.y, "languages under the logo").toBeGreaterThanOrEqual(logo.y + logo.height);
    expect(sections.y, "sections under languages and Sign out").toBeGreaterThanOrEqual(signOut.y + signOut.height);
    const viewport = page.viewportSize()!.width;
    expect(viewport - (signOut.x + signOut.width), "Sign out at the right edge").toBeLessThanOrEqual(16);
  } else {
    expect(Math.abs(middle(logo) - middle(langs)), "one row on wide screens").toBeLessThan(4);
    expect(Math.abs(middle(logo) - middle(sections)), "one row on wide screens").toBeLessThan(4);
  }
}

// Count lines are matched with visible=true: with Cache Components, Next keeps the
// previous page alive but hidden (React <Activity>), so an old count can still be in
// the DOM for a moment (strict-mode clash seen in CI, 2026-12-16).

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
    await expectAdminBarRows(page);
    await expectFits(page);
    await page.getByRole("link", { name: /Barangays.*Open the list/ }).click();

    // Page 1 of 7.
    await expect(page).toHaveURL(/\/en\/admin\/barangays$/);
    await expect(page.getByRole("heading", { name: "Barangays.", level: 1 })).toBeVisible();
    await expect(adminNav.getByRole("link", { name: "Barangays" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Showing 1–50 of 336 barangays").locator("visible=true")).toBeVisible();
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
    await expect(page.getByText("Showing 51–100 of 336 barangays").locator("visible=true")).toBeVisible();

    // The language switch keeps the page.
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page).toHaveURL(/\/tl\/admin\/barangays\?page=2$/);
    await expect(page.getByText("Ipinapakita ang 51–100 sa 336 na barangay").locator("visible=true")).toBeVisible();
    await expectAdminBarRows(page); // the longer Tagalog "Mag-sign out" keeps the rows
    await expectFits(page);

    // The last page has 36.
    await page.goto("/en/admin/barangays?page=7");
    await expect(page.getByText("Showing 301–336 of 336 barangays").locator("visible=true")).toBeVisible();
    await expect(pages.getByText("Next")).toHaveAttribute("aria-disabled", "true");

    // A page number that isn't one shows page 1; a page past the end goes back to page 1.
    await page.goto("/en/admin/barangays?page=abc");
    await expect(page.getByText("Showing 1–50 of 336 barangays").locator("visible=true")).toBeVisible();
    await page.goto("/en/admin/barangays?page=99");
    await expect(page).toHaveURL(/\/en\/admin\/barangays$/);
    await expect(page.getByText("Showing 1–50 of 336 barangays").locator("visible=true")).toBeVisible();

    // Home from the bar.
    await page.getByRole("link", { name: "Admin console" }).click();
    await expect(page).toHaveURL(/\/en\/admin$/);
  });

  test("filters and search live in the address and survive paging and the language switch (slice 1.6.1)", async ({ page }) => {
    const SDN = "1606700000";
    const SURIGAO = "1606724000";
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/en/admin/barangays");

    const search = page.getByRole("searchbox", { name: "Search barangay, city or municipality" });
    const province = page.getByRole("combobox", { name: "Province" });
    const city = page.getByRole("combobox", { name: "City or municipality" });
    const filters = page.getByRole("search", { name: "Filter barangays" });

    // The city waits for a province.
    await expect(city).toBeDisabled();
    await expect(city).toHaveText(/Choose a province first/);

    // Search on the button, without accents: "osmena" finds Osmeña.
    await search.fill("osmena");
    await filters.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/barangays\?q=osmena$/);
    await expect(page.getByText("Showing 1–1 of 1 barangays").locator("visible=true")).toBeVisible();
    await expect(page.getByText("Osmeña", { exact: true }).locator("visible=true")).toHaveCount(1);

    // One "Clear filters" only, the no-match card's (slice 2.3.0): the form has none.
    await expect(filters.getByRole("link", { name: "Clear filters" })).toHaveCount(0);
    // An empty search → the whole list.
    await search.fill("");
    await filters.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/barangays$/);
    await expect(search).toHaveValue("");

    // The dropdowns apply at once; the city follows the province.
    await province.selectOption({ label: "Surigao del Norte" });
    await expect(page).toHaveURL(new RegExp(`\\?province=${SDN}$`));
    await expect(city).toBeEnabled();
    await city.selectOption({ label: "City of Surigao" });
    await expect(page).toHaveURL(new RegExp(`\\?province=${SDN}&city=${SURIGAO}$`));
    await expect(page.getByText("Showing 1–50 of 54 barangays in City of Surigao").locator("visible=true")).toBeVisible();
    await expectFits(page);

    // Keyboard: the arrow keys step through a dropdown that applies on its own, and focus
    // stays on it after each apply (WCAG 3.2.2). Several quick presses make one
    // navigation, 400 ms after the last (slice 2.3.0). Phones use the native picker instead.
    if (!isPhone(page)) {
      await page.goto(`/en/admin/barangays?province=${SDN}`);
      let navigations = 0;
      page.on("request", (r) => {
        const h = r.headers();
        if (h["rsc"] === "1" && !h["next-router-prefetch"] && new URL(r.url()).pathname.endsWith("/admin/barangays")) navigations++;
      });
      await city.focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      const third = await city.locator("option").nth(3).getAttribute("value");
      await expect.poll(() => new URL(page.url()).searchParams.get("city")).toBe(third);
      await page.waitForTimeout(800); // longer than the delay: no second navigation follows
      expect(navigations, "three arrow presses, one navigation").toBe(1);
      const firstCity = new URL(page.url()).searchParams.get("city");
      await expect(city).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => new URL(page.url()).searchParams.get("city")).not.toBe(firstCity);
      await expect(city).toBeFocused();
      await expect(page.getByRole("status").filter({ hasText: "Showing" })).toContainText("barangays in");
      await page.goto(`/en/admin/barangays?province=${SDN}&city=${SURIGAO}`);
    }

    // Paging and the language switch keep the filters.
    await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(new RegExp(`\\?province=${SDN}&city=${SURIGAO}&page=2$`));
    await expect(page.getByText("Showing 51–54 of 54 barangays in City of Surigao").locator("visible=true")).toBeVisible();
    await page.getByRole("link", { name: "Bisaya" }).click();
    await expect(page).toHaveURL(new RegExp(`/ceb/admin/barangays\\?province=${SDN}&city=${SURIGAO}&page=2$`));
    await expect(page.getByText("Gipakita ang 51–54 sa 54 ka barangay sa City of Surigao").locator("visible=true")).toBeVisible();

    // Enter searches within the city; the dropdowns stay.
    await page.goto(`/en/admin/barangays?province=${SDN}&city=${SURIGAO}`);
    await search.fill("san");
    await search.press("Enter");
    await expect(page).toHaveURL(new RegExp(`\\?q=san&province=${SDN}&city=${SURIGAO}$`));
    await expect(page.getByText("Showing 1–7 of 7 barangays in City of Surigao").locator("visible=true")).toBeVisible();

    // Nothing matches: say so, offer the whole list.
    await search.fill("Lahug");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "No barangays match “Lahug”." })).toBeVisible();
    await expect(page.getByText("Check the spelling, or clear the filters to see all 336.")).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Clear filters" })).toHaveCount(1);
    await page.getByRole("main").getByRole("link", { name: "Clear filters" }).click();
    await expect(page.getByText("Showing 1–50 of 336 barangays").locator("visible=true")).toBeVisible();

    // Bad values are dropped quietly; a city alone gets its province; a city outside the province is dropped.
    await page.goto(`/en/admin/barangays?q=%20%20&province=abc&city=${SURIGAO}`);
    await expect(province).toHaveValue(SDN);
    await expect(city).toHaveValue(SURIGAO);
    await expect(page.getByText("Showing 1–50 of 54 barangays in City of Surigao").locator("visible=true")).toBeVisible();
    await page.goto(`/en/admin/barangays?province=${SDN}&city=0102800000`);
    await expect(city).toHaveValue("");
    await expect(page.getByText("Showing 1–50 of 335 barangays").locator("visible=true")).toBeVisible();

    // A page past the end keeps the filters.
    await page.goto(`/en/admin/barangays?city=${SURIGAO}&page=5`);
    await expect(page).toHaveURL(new RegExp(`\\?province=${SDN}&city=${SURIGAO}$`));

    // Slice 2.2.7: the test places, Bukidnon → Bagong Pag-asa-Test → Masagana-Test, labelled.
    await page.goto("/en/admin/barangays");
    await province.selectOption({ label: "Bukidnon" });
    await expect(city).toBeEnabled();
    await expect(city.getByRole("option")).toHaveText(["All cities and municipalities", "Bagong Pag-asa-Test"]);
    await city.selectOption({ label: "Bagong Pag-asa-Test" });
    await expect(page).toHaveURL(/\?province=1001300000&city=9901301000$/);
    await expect(page.getByText("Showing 1–1 of 1 barangays in Bagong Pag-asa-Test").locator("visible=true")).toBeVisible();
    const testRow = isPhone(page)
      ? page.getByRole("listitem").filter({ hasText: "Masagana-Test", visible: true })
      : page.getByRole("row").filter({ hasText: "Masagana-Test", visible: true });
    await expect(testRow).toHaveCount(1);
    await expect(testRow.getByText("Test", { exact: true })).toBeVisible();
    await expect(testRow).toContainText(/Bagong Pag-asa-Test.*Bukidnon/);
    await expectFits(page);
    await page.getByRole("link", { name: "Bisaya" }).click();
    await expect(testRow.getByText("Pagsulay", { exact: true })).toBeVisible();
  });

  test("status column and filter, every word over the barangay and its city, natural order (slice 2.3.0)", async ({ page }) => {
    let invite: SeededInvite | undefined;
    try {
      invite = await seedInvite();
      await setupClerkTestingToken({ page });
      await completeFirstSignIn(page, admin!);
      await page.goto("/en/admin/barangays");
      const search = page.getByRole("searchbox", { name: "Search barangay, city or municipality" });
      const status = page.getByRole("combobox", { name: "Status" });
      // The seeded barangay's row by its exact name (it sits in its own element) and its
      // city: a substring would also match "Barangay 10" for "Barangay 1", or a city
      // named like the barangay (review, slice 2.3.0).
      const rowsOf = (name: string, city: string) =>
        (isPhone(page) ? page.getByRole("listitem") : page.getByRole("row")).filter({
          has: page.getByText(name, { exact: true }),
          hasText: city,
          visible: true,
        });
      const seeded = () => rowsOf(invite!.barangay, invite!.city);

      // The status choices, in the canvas's words.
      await expect(status.getByRole("option")).toHaveText([
        "All statuses",
        "Not activated",
        "Invited",
        "Awaiting check",
        "Returned",
        "Activated · setting up",
      ]);
      if (!isPhone(page)) {
        await expect(page.getByRole("columnheader", { name: "Status" })).toBeVisible();
      }

      // Words over the barangay and its city: "barangay dapa" finds Dapa's numbered
      // barangays, in natural order (2 before 10).
      await search.fill("barangay dapa");
      await search.press("Enter");
      await expect(page).toHaveURL(/\?q=barangay\+dapa$/);
      await expect(page.getByText("Showing 1–13 of 13 barangays").locator("visible=true")).toBeVisible();
      const names = isPhone(page)
        ? page.getByRole("listitem").filter({ visible: true }).locator("strong > span:first-child")
        : page.getByRole("table").getByRole("rowheader").locator("span > span:first-child");
      await expect(names).toHaveText(Array.from({ length: 13 }, (_, i) => `Barangay ${i + 1}`));
      await expectFits(page);

      // The seeded invite's barangay shows "Invited"; the filter keeps it, the others drop it.
      await search.fill(`${invite.barangay} ${invite.city}`);
      await search.press("Enter");
      await expect(seeded()).toContainText("Invited");
      await status.selectOption({ label: "Invited" });
      await expect(page).toHaveURL(/&status=invited$/);
      await expect(seeded()).toContainText("Invited");
      await status.selectOption({ label: "Not activated" });
      await expect(page).toHaveURL(/&status=not_invited$/);
      await expect(seeded()).toHaveCount(0);

      // A status that nothing has (no return action before slice 2.3.3): the card says
      // the filters match nothing, not a search term, and offers the whole list.
      await page.goto("/en/admin/barangays?status=returned");
      await expect(page.getByRole("heading", { name: "No barangays match these filters." })).toBeVisible();
      // Nothing was typed, so no "Check the spelling" (design check, slice 2.3.0).
      await expect(page.getByText(/^Clear the filters to see all \d+\.$/)).toBeVisible();
      await page.goto("/en/admin/barangays?city=1606724000&status=returned");
      await expect(page.getByRole("heading", { name: "No barangays match these filters." })).toBeVisible();
      await expect(page.getByRole("main").getByRole("link", { name: "Clear filters" })).toHaveCount(1);

      // A bad status in the address is dropped quietly.
      await page.goto("/en/admin/barangays?status=live");
      await expect(status).toHaveValue("");
      await expect(page.getByText("Showing 1–50 of").locator("visible=true")).toBeVisible();

      // Tagalog and Bisaya: the filter keeps its status through the switch, and the
      // seeded barangay's chip is in that language.
      await page.goto(`/en/admin/barangays?status=invited&q=${encodeURIComponent(`${invite.barangay} ${invite.city}`)}`);
      await page.getByRole("link", { name: "Tagalog" }).click();
      await expect(page).toHaveURL(/\/tl\/admin\/barangays\?.*status=invited/);
      await expect(page.getByRole("combobox", { name: "Katayuan" })).toHaveValue("invited");
      await expect(seeded()).toContainText("Naimbitahan");
      await page.getByRole("link", { name: "Bisaya" }).click();
      await expect(page).toHaveURL(/\/ceb\/admin\/barangays\?.*status=invited/);
      await expect(page.getByRole("combobox", { name: "Kahimtang" })).toHaveValue("invited");
      await expect(page.getByRole("combobox", { name: "Kahimtang" }).getByRole("option")).toContainText(["Wala pa na-activate", "Gidapit"]);
      await expect(seeded()).toContainText("Gidapit");
    } finally {
      await deleteSeededInvite(invite);
    }
  });

  test("an admin who lost the role is signed out with a message", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await removeTestAdminRole(admin!);

    await page.goto("/en/admin/barangays");
    await expect(page).toHaveURL(/\/en\/admin\/login\?reason=not-allowed$/);
    await expect(formAlert(page)).toHaveText("This account can't open the admin console.");
    await expect(page.getByText("Showing")).toHaveCount(0);
  });
});
