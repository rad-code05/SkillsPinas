import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { captainTestEmail, createTestAdmin, deleteClerkUsers, deleteTestAccount, localStack, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";
import {
  applicationIds,
  deleteApplicationFiles,
  deleteSeededInvite,
  deleteSentApplication,
  joinedApplication,
  outboxFor,
  seedInvite,
  seedSentApplication,
  setApplicationEmail,
  setApplicationStatus,
  type SeededInvite,
  type SentApplication,
} from "./helpers/invites";
import { joinToDocuments } from "./helpers/join";

// Slice 2.3.3 (story 2.3, #46): the admin returns an application with reasons (canvas
// AdminBarangays, the reason panel), names the documents to send again and may add a
// note; the captain gets an email (reasons and documents, never the note), sees the
// returned screen on My application (canvas CaptainStatus), uploads the named
// documents again and sends it again; it comes back to the admin as Awaiting check.

test.describe.configure({ timeout: 300_000 });
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "edge cases: desktop only");

const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);
const NOTE = "The oath photo is blurred at the bottom. Please send a clearer one.";

let adminAccount: TestAccount | undefined;
const contexts: BrowserContext[] = [];
const seeded: SentApplication[] = [];
const joined: { invite: SeededInvite; email: string }[] = [];

test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
  for (const { invite, email } of joined.splice(0)) {
    try {
      await deleteApplicationFiles(invite.code, localStack());
      await deleteSeededInvite(invite);
    } finally {
      await deleteClerkUsers(email);
    }
  }
  for (const app of seeded.splice(0)) await deleteSentApplication(app, localStack());
  await deleteTestAccount(adminAccount);
  adminAccount = undefined;
});

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// Ours, not Next's route announcer (also role="alert").
const alert = (page: Page) => page.locator("main [role=alert]");
const returnButton = (page: Page) => page.getByRole("button", { name: "Return with reasons" });
const submit = (page: Page) => page.getByRole("button", { name: "Return to captain" });
const row = (page: Page, doc: string) => page.getByRole("listitem").filter({ has: page.getByText(doc, { exact: true }) });

/** The admin signs in in a browser of their own, the size of the captain's. */
async function adminPage(page: Page, info: TestInfo): Promise<Page> {
  adminAccount = await createTestAdmin();
  const context = await page.context().browser()!.newContext({ baseURL: info.project.use.baseURL, viewport: page.viewportSize() });
  contexts.push(context);
  const adminTab = await context.newPage();
  await setupClerkTestingToken({ page: adminTab });
  await completeFirstSignIn(adminTab, adminAccount);
  return adminTab;
}

test("return: the reasons, documents and note, the captain's email and returned screen, the new file and Send again", async ({ page }, info) => {
  const started = Date.now();
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  joined.push({ invite, email });

  // The captain joins and sends the ID and the oath.
  await joinToDocuments(page, invite.code);
  await page.getByLabel(/^Upload(ed)? Government ID/).first().setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Government ID")).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await page.getByLabel(/^Upload(ed)? Oath of office/).first().setInputFiles({ name: "oath.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Oath of office")).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await page.getByRole("checkbox", { name: /The information is true and I am the current barangay captain of / }).check();
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });

  // The admin opens it: Return with reasons swaps the panel in, the first reason focused.
  const { barangayId } = await applicationIds(invite.code);
  const tab = await adminPage(page, info);
  await tab.goto(`/en/admin/barangays/${barangayId}`);
  const main = tab.getByRole("main");
  await expect(main.getByText("Open each document, confirm the office with DILG, then activate. Or return it with reasons; the captain gets an email each time.")).toBeVisible();
  await returnButton(tab).click();
  await expect(tab.getByRole("checkbox", { name: "The name doesn't match the ID" })).toBeFocused();
  await expect(tab.getByRole("group", { name: "Why are you returning it? Pick one or more." })).toBeVisible();
  await expect(tab.getByRole("button", { name: "Activate barangay" })).toHaveCount(0);
  expect(await fits(tab)).toBe(true);

  // Refused in the page first: a reason, then a document, then the note "Other" needs.
  await submit(tab).click();
  await expect(alert(tab)).toHaveText("Pick at least one reason so the captain knows what to fix.");
  await tab.getByRole("checkbox", { name: "A document is unreadable or cut off" }).check();
  await tab.getByRole("checkbox", { name: "Other" }).check();
  await expect(alert(tab)).toHaveCount(0);
  await submit(tab).click();
  await expect(alert(tab)).toHaveText("Pick at least one document for the captain to send again.");
  await tab.getByRole("checkbox", { name: "Oath of office" }).check();
  await submit(tab).click();
  await expect(alert(tab)).toHaveText("Write a note: “Other” needs one, up to 500 characters.");
  await expect(tab.getByLabel("Note to the captain (required for Other)")).toHaveAttribute("aria-invalid", "true");
  expect(await joinedApplication(invite.code)).toMatchObject({ application_status: "awaiting_check" });

  await tab.getByLabel("Note to the captain (required for Other)").fill(NOTE);
  await submit(tab).click();
  const done = main.getByRole("status").filter({ hasText: "Returned. The captain was emailed." });
  await expect(done).toBeVisible({ timeout: 30_000 });
  await expect(done).toBeFocused();
  await expect(main.getByText(/^Returned by E2E Admin on .+ · waiting for new documents$/)).toBeVisible();
  await expect(main.getByText("Reasons: A document is unreadable or cut off and Other")).toBeVisible();
  await expect(main.getByText("To send again: Oath of office")).toBeVisible();
  await expect(main.getByText(`Note: ${NOTE}`)).toBeVisible();
  await expect(main.getByText("Returned", { exact: true })).toBeVisible();
  await expect(submit(tab)).toHaveCount(0);
  expect(await fits(tab)).toBe(true);
  expect(await joinedApplication(invite.code)).toMatchObject({ application_status: "returned" });

  // The captain's email: the reasons and the documents, a sign-in link, never the note.
  const mails = (await outboxFor(email, started)).filter((m) => m.subject === `Your SkillsPinas application for ${invite.barangay} was returned`);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.text).toContain("A document is unreadable or cut off");
  expect(mails[0]!.text).toContain("Oath of office");
  expect(mails[0]!.text).toContain("/en/sign-in");
  expect(mails[0]!.text + mails[0]!.html).not.toContain("blurred");

  // The captain: the join leads to My application, which shows the returned state.
  await page.goto("/en/join");
  await expect(page).toHaveURL(/\/en\/captain\/application$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Your application was returned." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What to fix" })).toBeVisible();
  await expect(page.getByText("A document is unreadable or cut off")).toBeVisible();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(row(page, "Oath of office")).toContainText("Named by the admin · upload a new file");
  await expect(row(page, "Government ID")).toContainText("Sent · JPG");
  await expect(page.getByText("Files you don't replace are kept.")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // Not yet: the named document needs its new file first.
  await page.getByRole("checkbox", { name: /The information is true and I am the current barangay captain of / }).check();
  await page.getByRole("button", { name: "Send again for checking" }).click();
  await expect(page.locator("main [role=alert]")).toHaveText("Upload a new file for: Oath of office.");

  await page.getByLabel(/^Upload new file Oath of office/).setInputFiles({ name: "oath-2.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Oath of office")).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await page.getByRole("button", { name: "Send again for checking" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sent for checking." })).toBeVisible({ timeout: 30_000 });
  expect(await joinedApplication(invite.code)).toMatchObject({ application_status: "awaiting_check" });

  // Back with the admin: Awaiting check, with the line about the earlier return.
  await tab.reload();
  await expect(main.getByText("Awaiting check", { exact: true })).toBeVisible();
  await expect(main.getByText(/^Sent again on .+, after it was returned on .+\. Reasons then: A document is unreadable or cut off and Other\.$/)).toBeVisible();
  await expect(tab.getByRole("button", { name: "Activate barangay" })).toBeVisible();
});

test("by keyboard only; Cancel; the email failing and sent again; an application decided meanwhile", async ({ page }, info) => {
  desktopOnly(info);
  // The outbox refuses @fail.invalid, like a provider error.
  const app = await seedSentApplication(localStack(), { email: `e2e-captain-${Date.now()}@fail.invalid` });
  seeded.push(app);
  const tab = await adminPage(page, info);
  await tab.goto(`/en/admin/barangays/${app.barangayId}`);

  // Cancel brings Activate back, with the focus on "Return with reasons".
  await returnButton(tab).focus();
  await tab.keyboard.press("Enter");
  await expect(tab.getByRole("checkbox", { name: "The name doesn't match the ID" })).toBeFocused();
  await tab.getByRole("button", { name: "Cancel" }).focus();
  await tab.keyboard.press("Enter");
  await expect(returnButton(tab)).toBeFocused();
  await expect(tab.getByRole("button", { name: "Activate barangay" })).toBeVisible();

  // The whole return by keyboard: Space ticks, Tab moves on, Enter sends.
  await tab.keyboard.press("Enter");
  await expect(tab.getByRole("checkbox", { name: "The name doesn't match the ID" })).toBeFocused();
  await tab.keyboard.press("Space");
  for (let i = 0; i < 3; i++) await tab.keyboard.press("Tab");
  await expect(tab.getByRole("checkbox", { name: "Government ID" })).toBeFocused();
  await tab.keyboard.press("Space");
  for (let i = 0; i < 4; i++) await tab.keyboard.press("Tab");
  await expect(submit(tab)).toBeFocused();
  await tab.keyboard.press("Enter");

  // Returned, but the captain's email can't go out: sent again once the address is fixed.
  await expect(alert(tab)).toHaveText("Returned, but the email to the captain couldn't be sent. Send it again below, or tell them by phone.", { timeout: 30_000 });
  await expect(alert(tab)).toBeFocused();
  await expect(tab.getByText("The email to the captain wasn't sent.")).toBeVisible();
  // "Send it again below": the button really is under the answer (2.3.3 review).
  const answerBox = await alert(tab).boundingBox();
  const againBox = await tab.getByRole("button", { name: "Send the email again" }).boundingBox();
  expect(againBox!.y).toBeGreaterThan(answerBox!.y + answerBox!.height);
  const started = Date.now();
  const fixed = `e2e-captain-${Date.now()}@example.com`;
  await setApplicationEmail(app.applicationId, fixed);
  await tab.getByRole("button", { name: "Send the email again" }).focus();
  await tab.keyboard.press("Enter");
  await expect(tab.getByRole("main").getByRole("status").filter({ hasText: "The email to the captain was sent." })).toBeFocused({ timeout: 30_000 });
  const mails = (await outboxFor(fixed, started)).filter((m) => m.subject === `Your SkillsPinas application for ${app.barangay} was returned`);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.text).toContain("The name doesn't match the ID");

  // Another application, decided by another admin while this one has the panel open.
  const other = await seedSentApplication(localStack());
  seeded.push(other);
  await tab.goto(`/en/admin/barangays/${other.barangayId}`);
  await returnButton(tab).click();
  await tab.getByRole("checkbox", { name: "The name doesn't match the ID" }).check();
  await tab.getByRole("checkbox", { name: "Government ID" }).check();
  await setApplicationStatus(other.applicationId, "returned");
  await submit(tab).click();
  await expect(alert(tab)).toHaveText("This application was already decided or has changed. The page now shows where it stands.", { timeout: 30_000 });
  await expect(tab.getByText("Returned", { exact: true })).toBeVisible();
  await expect(submit(tab)).toHaveCount(0);
});
