import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, localStack, type TestAccount } from "../helpers/accounts";
import { completeFirstSignIn } from "../helpers/admin-sign-in";
import { deleteSentApplication, seedSentApplication, type SentApplication } from "../helpers/invites";

// Slice 2.3.1 (story 2.3, #46): the application screen labels a test place "Test". There
// is one test barangay (Masagana-Test) and admin-invites.spec.ts sends to it, so this
// test seeds its application there from this project, which runs alone after all the
// others (no grant is changed here).

test.describe.configure({ timeout: 90_000 });

let admin: TestAccount | undefined;
let app: SentApplication | undefined;

test.afterEach(async () => {
  await deleteSentApplication(app, localStack());
  await deleteTestAccount(admin);
});

test("a test place's application shows its Test label, in Tagalog too (slice 2.3.1)", async ({ page }) => {
  admin = await createTestAdmin();
  app = await seedSentApplication(localStack(), { barangay: "Masagana-Test" });
  await setupClerkTestingToken({ page });
  await completeFirstSignIn(page, admin);
  await page.goto(`/en/admin/barangays/${app.barangayId}`);
  const heading = page.getByRole("main").getByRole("heading", { level: 1 });
  await expect(heading).toContainText("Masagana-Test.");
  await expect(heading.getByText("Test", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Tagalog" }).click();
  await expect(page).toHaveURL(new URL(`/tl/admin/barangays/${app.barangayId}`, page.url()).href);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 }).getByText("Pagsubok", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Aplikasyon" }).getByText("Government ID", { exact: true })).toBeVisible();
});
