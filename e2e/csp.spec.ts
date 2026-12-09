import { expect, test, type Page } from "@playwright/test";
import { contentSecurityPolicy } from "../src/server/security/csp";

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
async function watchProblems(page: Page, baseURL: string | undefined) {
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
    await page.waitForLoadState("networkidle");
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

// Redirects and paths outside the locale routes (not matched by the proxy) carry it too.
for (const path of ["/", "/foo.txt", "/_next/static/missing.js"]) {
  test(`${path} carries the exact production policy`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["content-security-policy"]).toBe(productionPolicy);
  });
}
