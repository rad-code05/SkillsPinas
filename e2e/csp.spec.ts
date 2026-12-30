import { expect, test, type Page } from "@playwright/test";
import { clerkFrontendApiHost, contentSecurityPolicy, supabaseOrigin } from "../src/server/security/csp";

const locales = ["en", "tl", "ceb"] as const;
// The served header must be exactly what the one builder produces for production.
const productionPolicy = contentSecurityPolicy({ dev: false });

declare global {
  interface Window {
    __cspViolations: string[];
  }
}

// Collect every sign of a blocked resource: violation events (registered before any
// page script runs), CSP console errors (also covers workers) and failed same-origin
// requests (an upgraded or blocked asset raises no violation event).
// `waitFor: "network-idle"` suits static pages. Sign-in pages keep a connection to
// Clerk open, so they never go idle: there we wait for the form, then a moment.
async function watchProblems(page: Page, baseURL: string | undefined, waitFor: "network-idle" | "settle" = "network-idle") {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Content Security Policy")) {
      problems.push(`console: ${message.text()}`);
    }
  });
  page.on("requestfailed", (request) => {
    if (baseURL && request.url().startsWith(baseURL)) {
      problems.push(`request failed: ${request.url()} ${request.failure()?.errorText}`);
    }
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(
        `${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`,
      );
    });
  });
  return async () => {
    // Let late scripts (hydration, prefetch) run before reading the lists.
    if (waitFor === "network-idle") await page.waitForLoadState("networkidle");
    else await page.waitForTimeout(1_500);
    const events = await page.evaluate(() => window.__cspViolations);
    return [...events, ...problems];
  };
}

for (const locale of locales) {
  test(`home page in ${locale} runs with no CSP violations`, async ({ page, baseURL }) => {
    const problems = await watchProblems(page, baseURL);
    const response = await page.goto(`/${locale}`);

    expect(response?.headers()["content-security-policy"]).toBe(productionPolicy);
    expect(await problems()).toEqual([]);
  });

  test(`404 page in ${locale} runs with no CSP violations`, async ({ page, baseURL }) => {
    const problems = await watchProblems(page, baseURL);
    const response = await page.goto(`/${locale}/no-such-page`);

    expect(response?.status()).toBe(404);
    expect(response?.headers()["content-security-policy"]).toBe(productionPolicy);
    expect(await problems()).toEqual([]);
  });
}

test("the page is still interactive under the CSP (hydration ran)", async ({ page, baseURL }) => {
  const problems = await watchProblems(page, baseURL);
  await page.goto("/en");
  // A marker on window survives only a client-side navigation, which needs React
  // to have hydrated, which needs the inline bootstrap scripts the CSP allows.
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await page.getByRole("link", { name: "Tagalog" }).click();
  await expect(page).toHaveURL(/\/tl$/);
  expect(
    await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept),
  ).toBe(true);
  expect(await problems()).toEqual([]);
});

// Sign-in pages: the same policy plus Clerk's hosts (story 1.3), and Clerk still loads.
const signInPolicy = contentSecurityPolicy({
  dev: false,
  clerkFrontendApi: clerkFrontendApiHost(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
});

for (const locale of locales) {
  test(`admin login in ${locale} carries the sign-in policy and runs with no CSP violations`, async ({ page, baseURL }) => {
    expect(signInPolicy).toContain(".clerk.accounts.dev");
    const problems = await watchProblems(page, baseURL, "settle");
    const response = await page.goto(`/${locale}/admin/login`);

    expect(response?.headers()["content-security-policy"]).toBe(signInPolicy);
    // The form only appears once Clerk's script has loaded under this policy.
    await expect(page.locator('input[name="email"]')).toBeVisible();
    expect(await problems()).toEqual([]);
  });
}

// The captain join loads Clerk too (story 2.2, slice 2.2.1), and uploads proof of office
// from the browser to Supabase Storage (slice 2.2.2): the sign-in policy plus that one host.
const joinPolicy = contentSecurityPolicy({
  dev: false,
  clerkFrontendApi: clerkFrontendApiHost(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
  supabaseOrigin: supabaseOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL),
});

test("the captain join carries the sign-in policy plus Supabase, and Clerk loads with no CSP violations", async ({ page, baseURL }) => {
  expect(joinPolicy).not.toBe(signInPolicy);
  const problems = await watchProblems(page, baseURL, "settle");
  const response = await page.goto("/en/join");
  expect(response?.headers()["content-security-policy"]).toBe(joinPolicy);
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded))).toBe(true);
  expect(await problems()).toEqual([]);
});

// My application uploads a returned application's documents again (slice 2.3.3): the
// join's policy there, the sign-in policy on the rest of the captain area.
test("My application carries the join's policy (uploads), the other captain pages the sign-in policy", async ({ request }) => {
  for (const locale of ["en", "tl", "ceb"]) {
    const response = await request.get(`/${locale}/captain/application`, { maxRedirects: 0 });
    expect(response.headers()["content-security-policy"]).toBe(joinPolicy);
  }
  const other = await request.get("/en/captain/barangay", { maxRedirects: 0 });
  expect(other.headers()["content-security-policy"]).toBe(signInPolicy);
});

// Redirects and paths outside the locale routes (not matched by the proxy) carry it too.
for (const path of ["/", "/foo.txt", "/_next/static/missing.js"]) {
  test(`${path} carries the exact production policy`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["content-security-policy"]).toBe(productionPolicy);
  });
}
