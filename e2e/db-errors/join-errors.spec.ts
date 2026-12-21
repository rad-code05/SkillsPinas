import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";
import { captainTestEmail, clerkUserIds, deleteClerkUsers, localStack } from "../helpers/accounts";
import { applicationDocuments, deleteApplicationFiles, deleteSeededInvite, joinedApplication, seedInvite, testIp, type SeededInvite } from "../helpers/invites";
import { joinToDocuments } from "../helpers/join";
import { breakGrant, repairAllGrants, repairGrant } from "../helpers/local-db";

// Slices 2.2.0 to 2.2.3 (story 2.2, #45): the join page when the database refuses
// the code check, the claim, a document's record or the send for checking. Runs in the db-errors project (after the others, one test at a time).

test.describe.configure({ mode: "serial", timeout: 120_000 });

let invite: SeededInvite | undefined;
const emails: string[] = [];
test.beforeAll(repairAllGrants);
test.afterAll(repairAllGrants);
test.afterEach(async () => {
  // The local rows first: a Clerk hiccup must not leave them behind (pgTAP counts rows).
  try {
    if (invite) await deleteApplicationFiles(invite.code, localStack());
    await deleteSeededInvite(invite);
    invite = undefined;
  } finally {
    for (const email of emails.splice(0)) await deleteClerkUsers(email);
  }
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
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Something went wrong on our side. Try again in a minute.");
    await expect(page.getByText(invite.fullName)).toHaveCount(0);
    await expect(box).toHaveValue(invite.code);
  } finally {
    await repairGrant("joinCodeCheck");
  }

  await page.getByRole("button", { name: "Check invite" }).click();
  await expect(page.getByText(invite.fullName)).toBeVisible();
});

test("the claim can't run after the sign-up: a helpful message, the account is kept, and a new try finishes it (slice 2.2.1)", async ({ page }) => {
  const email = captainTestEmail();
  invite = await seedInvite({ email });
  emails.push(email);
  // Clerk's testing token lets the sign-up past its bot check.
  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/en/join#code=${invite.code}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password." })).toBeFocused();
  await page.getByLabel("Password", { exact: true }).fill(`Kapitan e2e ${crypto.randomUUID()} 2026`);

  await breakGrant("joinClaim");
  try {
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Something went wrong on our side. Try again in a minute.", {
      timeout: 30_000,
    });
    // A database error may hide a saved claim, so the new account is never deleted
    // after one; the invite is still open (Sent).
    expect(await clerkUserIds(email)).toHaveLength(1);
    expect(await joinedApplication(invite.code)).toEqual({ invite_status: "sent", application_status: null, display_name: null });
  } finally {
    await repairGrant("joinClaim");
  }

  // The new try runs only the claim (no second account).
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.getByRole("heading", { name: "Set up your authenticator app." })).toBeFocused({ timeout: 30_000 });
  expect(await clerkUserIds(email)).toHaveLength(1);
  expect(await joinedApplication(invite.code)).toEqual({ invite_status: "used", application_status: "unfinished", display_name: invite.fullName });
});

test("a document can't be recorded: a helpful message, and Try again records it once it can (slice 2.2.2)", async ({ page }) => {
  const email = captainTestEmail();
  invite = await seedInvite({ email });
  emails.push(email);
  await joinToDocuments(page, invite.code);
  const idRow = page.getByRole("listitem").filter({ has: page.getByText("Government ID", { exact: true }) });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

  await breakGrant("recordDocument");
  try {
    await page.getByLabel("Upload Government ID").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await expect(idRow).toContainText("The upload didn't work. Check your connection and try again.", { timeout: 30_000 });
    expect(await applicationDocuments(invite.code)).toEqual([]);
  } finally {
    await repairGrant("recordDocument");
  }

  await idRow.getByRole("button", { name: "Try again Government ID" }).click();
  await expect(idRow).toContainText("Uploaded · JPG", { timeout: 30_000 });
  expect((await applicationDocuments(invite.code)).map((d) => d.kind)).toEqual(["id"]);
});

test("Send for checking can't run: a helpful message, nothing sent, and it sends once it can (slice 2.2.3)", async ({ page }) => {
  const email = captainTestEmail();
  invite = await seedInvite({ email });
  emails.push(email);
  await joinToDocuments(page, invite.code);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  await page.getByLabel("Upload Government ID").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("listitem").filter({ has: page.getByText("Government ID", { exact: true }) })).toContainText("Uploaded · JPG", {
    timeout: 30_000,
  });
  await page.getByRole("checkbox", { name: /The information is true/ }).check();

  await breakGrant("submitApplication");
  try {
    await page.getByRole("button", { name: "Send for checking" }).click();
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toHaveText(
      "Your application wasn't sent. Check your connection and try again.",
      { timeout: 30_000 },
    );
    expect((await joinedApplication(invite.code))?.application_status).toBe("unfinished");
  } finally {
    await repairGrant("submitApplication");
  }

  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });
  expect((await joinedApplication(invite.code))?.application_status).toBe("awaiting_check");
});
