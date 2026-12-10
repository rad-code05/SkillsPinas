import { expect, test } from "@playwright/test";
import en from "../messages/en.json";
import tl from "../messages/tl.json";
import ceb from "../messages/ceb.json";

const locales = { en, tl, ceb } as const;

test("the bare address opens the English home page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
});

test.describe("with a Tagalog browser", () => {
  test.use({ locale: "tl" });

  test("the bare address still opens English (no language detection)", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
  });
});

for (const [locale, messages] of Object.entries(locales)) {
  test(`home page renders in ${locale}`, async ({ page }) => {
    await page.goto(`/${locale}`);

    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page).toHaveTitle(messages.Metadata.title);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      messages.Home.title,
    );
    await expect(
      page.getByRole("link", { name: messages.Header.home }),
    ).toBeVisible();
  });

  test(`unknown page shows the translated 404 in ${locale}`, async ({ page }) => {
    const response = await page.goto(`/${locale}/no-such-page`);

    expect(response?.status()).toBe(404);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      messages.NotFound.title,
    );
    await page.getByRole("link", { name: messages.NotFound.back }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });
}

test("language switch changes the page language", async ({ page }) => {
  await page.goto("/en");
  const nav = page.getByRole("navigation", { name: en.Header.language });

  await nav.getByRole("link", { name: "Tagalog" }).click();
  await expect(page).toHaveURL(/\/tl$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "tl");

  await page
    .getByRole("navigation", { name: tl.Header.language })
    .getByRole("link", { name: "Bisaya" })
    .click();
  await expect(page).toHaveURL(/\/ceb$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ceb");
});

test("the page fits the screen without sideways scrolling", async ({ page }) => {
  await page.goto("/ceb");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the logo and language switch do not overlap", async ({ page }) => {
  await page.goto("/ceb");
  const logo = await page.getByRole("link", { name: ceb.Header.home }).boundingBox();
  const nav = await page
    .getByRole("navigation", { name: ceb.Header.language })
    .boundingBox();
  expect(logo && nav).toBeTruthy();
  const sideBySide = logo!.x + logo!.width <= nav!.x;
  const stacked = logo!.y + logo!.height <= nav!.y;
  expect(sideBySide || stacked).toBe(true);
});

test("an unknown language shows the 404 page", async ({ page }) => {
  const response = await page.goto("/xx");
  expect(response?.status()).toBe(404);
});

test("responses carry the baseline security headers", async ({ request }) => {
  const response = await request.get("/en");
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
});

for (const path of ["/", "/en", "/en/no-such-page", "/brand-icon.svg"]) {
  test(`${path} carries the cross-origin isolation headers`, async ({ request }) => {
    const headers = (await request.get(path, { maxRedirects: 0 })).headers();
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(headers["cross-origin-resource-policy"]).toBe("same-origin");
  });
}

// The language lives in the URL; next-intl must not store it in a cookie.
for (const path of ["/", "/en", "/tl", "/ceb", "/en/no-such-page"]) {
  test(`${path} sets no cookie`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["set-cookie"]).toBeUndefined();
  });
}

test("switching language leaves no cookie behind", async ({ page, context }) => {
  await page.goto("/en");
  await page.getByRole("link", { name: "Tagalog" }).click();
  await expect(page).toHaveURL(/\/tl$/);
  expect(await context.cookies()).toEqual([]);
});
