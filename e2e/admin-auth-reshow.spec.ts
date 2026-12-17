import { expect, test, type Page } from "@playwright/test";

// Slice 2.1.1 (follow-up from 1.5.0's review): with Cache Components, Next keeps a
// page it navigates away from alive but hidden (React <Activity>) and shows it
// again on Back. AdminSignIn and AdminRecover move focus to the step title on a
// new step only; shown again, they must leave focus alone, like a fresh page.

/** The visible step title (h2, tabIndex -1); the hidden page has one too. */
const stepTitle = (page: Page) => page.locator('h2[tabindex="-1"]:visible');

test("the login shown again by Back does not move focus to its title", async ({ page }) => {
  await page.goto("/en/admin/login");
  await expect(stepTitle(page)).toBeVisible();
  await page.getByRole("link", { name: "Forgot?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password." })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await expect(stepTitle(page)).toBeVisible();
  await expect(stepTitle(page)).not.toBeFocused();
});

test("the password reset shown again by Back does not move focus to its title", async ({ page }) => {
  await page.goto("/en/admin/recover");
  await expect(page.getByRole("heading", { name: "Reset your password." })).toBeVisible();
  await page.getByRole("link", { name: "Back to log in" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login/);

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Reset your password." })).toBeVisible();
  await expect(stepTitle(page)).not.toBeFocused();
});
