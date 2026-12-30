import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, localStack, type TestAccount } from "../helpers/accounts";
import { deleteSentApplication, seedSentApplication } from "../helpers/invites";
import { completeFirstSignIn } from "../helpers/admin-sign-in";
import { breakGrant, repairAllGrants, repairGrant } from "../helpers/local-db";

// Slice 1.6.1 (story 1.6, #15): what an admin sees when the database refuses.
// These tests change grants in the LOCAL database, which would break every other
// test running at the same time, so they live in their own Playwright project
// ("db-errors") that runs after all the others, one test at a time.

test.describe.configure({ mode: "serial", timeout: 90_000 });

let admin: TestAccount | undefined;

// A run that crashed half-way may have left a grant revoked.
test.beforeAll(repairAllGrants);
test.afterAll(repairAllGrants);

test.beforeEach(async () => {
  admin = undefined;
  admin = await createTestAdmin();
});

test.afterEach(async () => {
  await deleteTestAccount(admin);
});

test("the barangay list can't load: error card, then Try again works", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin!);

  await breakGrant("barangayList");
  try {
    await page.goto("/en/admin/barangays?page=2");
    const card = page.getByRole("alert").filter({ hasText: "We couldn't load the barangays" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Try again in a moment. If it keeps happening, tell another admin.")).toBeVisible();
    await expect(page.getByText("Showing")).toHaveCount(0);
    // The admin bar and the filters still work.
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search barangay" })).toBeVisible();
  } finally {
    await repairGrant("barangayList");
  }

  // Try again keeps the page the admin was on.
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/barangays\?page=2$/);
  await expect(page.getByText("Showing 51–100 of 336 barangays").locator("visible=true")).toBeVisible();
});

test("the application screen can't load: error card, then Try again works (slice 2.3.1)", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin!);
  // Any barangay's page: the first one in the list.
  await page.goto("/en/admin/barangays");
  await page.locator('main a[href*="/admin/barangays/"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/barangays\/[0-9a-f-]{36}$/);
  const address = page.url();

  await breakGrant("barangayApplication");
  try {
    await page.reload();
    const card = page.getByRole("alert").filter({ hasText: "We couldn't load this barangay" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Try again in a moment. If it keeps happening, tell another admin.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Steps" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Barangays" }).last()).toBeVisible();
  } finally {
    await repairGrant("barangayApplication");
  }

  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole("list", { name: "Steps" })).toBeVisible();
});

test("Activate refused by the database: the form says so and keeps the tick and date, then works (slice 2.3.2)", async ({ page }) => {
  const app = await seedSentApplication(localStack());
  try {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto(`/en/admin/barangays/${app.barangayId}`);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    await page.getByRole("checkbox", { name: /^Office confirmed with DILG on/ }).check();
    await page.getByLabel("Date confirmed").fill(today);

    await breakGrant("activate");
    try {
      await page.getByRole("button", { name: "Activate barangay" }).click();
      await expect(page.locator("main [role=alert]")).toHaveText("The barangay couldn't be activated. Try again in a moment.", { timeout: 30_000 });
      await expect(page.getByText("Awaiting check", { exact: true })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: /^Office confirmed with DILG on/ })).toBeChecked();
      await expect(page.getByLabel("Date confirmed")).toHaveValue(today);
    } finally {
      await repairGrant("activate");
    }

    await page.getByRole("button", { name: "Activate barangay" }).click();
    await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Activated. The captain was emailed." })).toBeVisible({ timeout: 30_000 });
  } finally {
    await deleteSentApplication(app, localStack());
  }
});

test("Return refused by the database: the form says so and keeps the picks and note, then works (slice 2.3.3)", async ({ page }) => {
  const app = await seedSentApplication(localStack());
  try {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto(`/en/admin/barangays/${app.barangayId}`);
    await page.getByRole("button", { name: "Return with reasons" }).click();
    await page.getByRole("checkbox", { name: "Other" }).check();
    await page.getByRole("checkbox", { name: "Government ID" }).check();
    await page.getByLabel("Note to the captain (required for Other)").fill("Send a clearer photo, please.");

    await breakGrant("returnApplication");
    try {
      await page.getByRole("button", { name: "Return to captain" }).click();
      await expect(page.locator("main [role=alert]")).toHaveText("The application couldn't be returned. Try again in a moment.", { timeout: 30_000 });
      await expect(page.getByText("Awaiting check", { exact: true })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "Other" })).toBeChecked();
      await expect(page.getByRole("checkbox", { name: "Government ID" })).toBeChecked();
      await expect(page.getByLabel("Note to the captain (required for Other)")).toHaveValue("Send a clearer photo, please.");
    } finally {
      await repairGrant("returnApplication");
    }

    await page.getByRole("button", { name: "Return to captain" }).click();
    await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Returned. The captain was emailed." })).toBeVisible({ timeout: 30_000 });
  } finally {
    await deleteSentApplication(app, localStack());
  }
});

test("the invites page can't load the barangays: error card, then Try again works (slice 2.1.0)", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin!);

  await breakGrant("invitePicker");
  try {
    await page.goto("/en/admin/invites");
    const card = page.getByRole("alert").filter({ hasText: "We couldn't load the barangays" });
    await expect(card).toBeVisible();
    // No form without the barangays: nothing to send by mistake.
    await expect(page.getByRole("button", { name: "Send invite" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
  } finally {
    await repairGrant("invitePicker");
  }

  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/invites$/);
  await expect(page.getByRole("button", { name: "Send invite" })).toBeVisible();
});

test("the sent invites can't load: error card beside a working form, then Try again works (slice 2.1.1)", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin!);

  await breakGrant("inviteList");
  try {
    await page.goto("/en/admin/invites");
    const card = page.getByRole("alert").filter({ hasText: "We couldn't load the sent invites" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Try again in a moment. If it keeps happening, tell another admin.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Resend the invite/ })).toHaveCount(0);
    // The invite form still works without the list.
    await expect(page.getByRole("button", { name: "Send invite" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
  } finally {
    await repairGrant("inviteList");
  }

  await page.getByRole("alert").filter({ hasText: "We couldn't load the sent invites" }).getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/invites$/);
  await expect(page.getByRole("heading", { name: "Sent invites", exact: true })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "We couldn't load the sent invites" })).toHaveCount(0);
});

test("the console can't look the admin up: console error page, then Try again works", async ({ page }) => {
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin!);

  const card = page.getByRole("alert");
  await breakGrant("userLookup");
  try {
    await page.goto("/tl/admin/barangays");
    // In the visitor's language, not Next's own English error page.
    await expect(card.getByRole("heading", { name: "Hindi namin mabuksan ang admin console.", level: 1 })).toBeVisible();
    await expect(card.getByText("Subukan ulit mamaya.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mga barangay." })).toHaveCount(0);
  } finally {
    await repairGrant("userLookup");
  }

  await card.getByRole("button", { name: "Subukan ulit" }).click();
  await expect(page.getByRole("heading", { name: "Mga barangay.", level: 1 })).toBeVisible();
});
