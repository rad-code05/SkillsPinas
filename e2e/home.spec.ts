import { expect, test } from "@playwright/test";
import en from "../messages/en.json";
import tl from "../messages/tl.json";
import ceb from "../messages/ceb.json";

const locales = { en, tl, ceb } as const;

test("the bare address sends visitors to the English home page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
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
}

test("language switch changes the page language", async ({ page }) => {
  await page.goto("/en");
  const nav = page.getByRole("navigation", { name: en.Header.language });

  await nav.getByRole("link", { name: "TL" }).click();
  await expect(page).toHaveURL(/\/tl$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "tl");

  await page
    .getByRole("navigation", { name: tl.Header.language })
    .getByRole("link", { name: "CEB" })
    .click();
  await expect(page).toHaveURL(/\/ceb$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ceb");
});

test("the page fits the screen without sideways scrolling", async ({ page }) => {
  await page.goto("/en");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("an unknown language shows the not-found page", async ({ page }) => {
  const response = await page.goto("/xx");
  expect(response?.status()).toBe(404);
});
