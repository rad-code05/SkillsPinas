import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";

// Slice 2.2.4: a session token that missed its refresh is not an ended session.
// Clerk's token lives 60 s; the browser refreshes it through Clerk's FAPI every 50 s.
// When FAPI can't be reached for a while (patchy mobile data; the shared dev instance
// in CI, "FAPI request failed after 4 attempts"), the next client-side navigation
// arrives with an expired token. Only a full page load can refresh it (Clerk's
// handshake), so the proxy answers 401 and Next loads the page in full
// (src/server/auth/return-path.ts). Before, the proxy sent that navigation to the
// login with "Please sign in again" (the flaky "filters and search" test, PR #55).
//
// The test lets the token really expire with its refresh blocked (Playwright can't
// take the cookie out of a request, and a cleared cookie is written back from memory
// by Clerk's script). Desktop only: the rule doesn't depend on the screen, and the
// wait costs up to a minute. An ended session on a page load (what the 401 leads to)
// is tested in admin-sign-in.spec.ts. After the full page load Clerk's own script
// is blocked too, so the console shows Clerk load errors: expected, harmless here.

/**
 * Stops the browser script's calls to Clerk's FAPI (the token refresh and the
 * client poll, which also carries a token), as an unreachable FAPI would. Page loads
 * still go through: Clerk's handshake is one.
 */
async function blockTokenRefresh(page: Page) {
  await page.route(/\.clerk\.accounts\.dev\//, (route) =>
    route.request().resourceType() === "document" ? route.fallback() : route.abort(),
  );
}

/**
 * Waits until every session token cookie in the browser has expired (its JWT `exp`),
 * past the 5 s clock skew Clerk's server allows (DEFAULT_CLOCK_SKEW_IN_MS in @clerk/backend).
 */
async function waitForTokenExpiry(page: Page) {
  const latestExpiry = async () => {
    const tokens = (await page.context().cookies()).filter((c) => c.name.startsWith("__session") && c.value.includes("."));
    expect(tokens.length, "a session token cookie").toBeGreaterThan(0);
    return Math.max(...tokens.map((c) => JSON.parse(Buffer.from(c.value.split(".")[1], "base64url").toString()).exp as number));
  };
  await expect
    .poll(async () => (await latestExpiry()) * 1000 < Date.now() - 8_000, { timeout: 80_000, intervals: [2_000] })
    .toBe(true);
}

test.describe("admin session token refresh", () => {
  let admin: TestAccount | undefined;

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteTestAccount(admin);
  });

  test("a token that missed its refresh: the next search still works, signed in", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "the proxy rule doesn't depend on the screen; the wait is long");
    test.setTimeout(150_000);
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/en/admin/barangays");
    await expect(page.getByRole("heading", { name: "Barangays.", level: 1 })).toBeVisible();

    await blockTokenRefresh(page);
    await waitForTokenExpiry(page);

    // Statuses of the client-side navigations (Next's RSC fetches) to the list, and any login request.
    const fetchStatuses: number[] = [];
    page.on("response", (response) => {
      const isList = new URL(response.url()).pathname === "/en/admin/barangays";
      if (isList && response.request().headers()["rsc"] === "1") fetchStatuses.push(response.status());
    });
    const loginRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/en/admin/login") loginRequests.push(request.url());
    });

    // A search: a navigation Next can't have prefetched while the token was valid.
    await page.getByRole("searchbox", { name: "Search barangay" }).fill("osmena");
    await page.getByRole("search", { name: "Filter barangays" }).getByRole("button", { name: "Search" }).click();

    await expect(page).toHaveURL(/\/en\/admin\/barangays\?q=osmena$/, { timeout: 15_000 });
    await expect(page.getByText("Showing 1–1 of 1 barangays").locator("visible=true")).toBeVisible();
    // The path under test: the fetch got the 401, then the page loaded in full (Clerk's handshake).
    expect(fetchStatuses).toContain(401);
    expect(loginRequests, "never through the login").toEqual([]);
  });
});
