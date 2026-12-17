import { expect, test } from "@playwright/test";
import { deleteSeededInvite, seedInvite, testIp, type SeededInvite } from "../helpers/invites";
import { breakGrant, repairAllGrants, repairGrant } from "../helpers/local-db";

// Slice 2.2.0 (story 2.2, #45): the join page when the database refuses the code
// check. Runs in the db-errors project (after the others, one test at a time).

test.describe.configure({ mode: "serial", timeout: 60_000 });

let invite: SeededInvite | undefined;
test.beforeAll(repairAllGrants);
test.afterAll(repairAllGrants);
test.afterEach(async () => {
  await deleteSeededInvite(invite);
  invite = undefined;
});

test("the code check can't run: a helpful message, and the same code works once it can", async ({ page }) => {
  invite = await seedInvite();
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto("/en/join");
  const box = page.getByRole("textbox", { name: "Invite code" });

  await breakGrant("joinCodeCheck");
  try {
    await box.fill(invite.code);
    await page.getByRole("button", { name: "Check invite" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Something went wrong on our side. Try again in a minute.");
    await expect(page.getByText(invite.fullName)).toHaveCount(0);
    await expect(box).toHaveValue(invite.code);
  } finally {
    await repairGrant("joinCodeCheck");
  }

  await page.getByRole("button", { name: "Check invite" }).click();
  await expect(page.getByText(invite.fullName)).toBeVisible();
});
