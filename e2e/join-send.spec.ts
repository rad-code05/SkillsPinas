import { expect, test, type Page } from "@playwright/test";
import { captainTestEmail, deleteClerkUsers, localStack } from "./helpers/accounts";
import {
  ageApplicationFiles,
  applicationDocuments,
  deleteApplicationFiles,
  deleteSeededInvite,
  joinedApplication,
  outboxFor,
  seedInvite,
  type SeededInvite,
} from "./helpers/invites";
import { joinToDocuments, signInWithAuthenticator } from "./helpers/join";

// Slice 2.2.3 (story 2.2, #45): the attestation, "Send for checking", the admins'
// email, My application, and a later sign-in to finish. Each test makes one Clerk
// account (ticket); a later sign-in uses the same account.

test.describe.configure({ timeout: 240_000 });

const ADMINS = process.env.ADMIN_NOTIFY_EMAIL ?? "admins@e2e.skillspinas.test";

const made: { invite: SeededInvite; email: string }[] = [];
test.afterEach(async () => {
  for (const { invite, email } of made.splice(0)) {
    try {
      await deleteApplicationFiles(invite.code, localStack());
      await deleteSeededInvite(invite);
    } finally {
      await deleteClerkUsers(email);
    }
  }
});

async function seedCaptainInvite() {
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  made.push({ invite, email });
  return { invite, email };
}

const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const row = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const tick = (page: Page) => page.getByRole("checkbox", { name: /The information is true and I am the current barangay captain of / });
const send = (page: Page) => page.getByRole("button", { name: "Send for checking" });
// Ours, not Next's route announcer (also role="alert").
const alert = (page: Page) => page.locator("main [role=alert]");

async function uploadId(page: Page) {
  await page.getByLabel(/^Upload(ed)? Government ID/).first().setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Government ID")).toContainText("Uploaded · JPG", { timeout: 30_000 });
}

test("send for checking: the tick and the ID first, then Sent, the admins' email and My application", async ({ page }) => {
  const started = Date.now();
  const { invite, email } = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);

  // Refused in the page first: no ID, then no tick.
  await send(page).click();
  await expect(alert(page)).toHaveText("Upload your government ID.");
  await uploadId(page);
  await page.getByLabel("Upload Oath of office").setInputFiles({ name: "oath.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(row(page, "Oath of office")).toContainText("Uploaded · PDF", { timeout: 30_000 });
  await send(page).click();
  await expect(alert(page)).toHaveText("Tick the box to confirm the information is true.");
  await expect(tick(page)).toHaveAttribute("aria-invalid", "true");
  expect(await fits(page)).toBe(true);

  await tick(page).check();
  await send(page).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });
  await expect(page.getByText("Awaiting admin check")).toBeVisible();
  await expect(page.getByText("All done")).toBeVisible();
  expect(await fits(page)).toBe(true);
  expect((await joinedApplication(invite.code))?.application_status).toBe("awaiting_check");

  // The admins' email: the barangay and a sign-in link only (no name, no email, no files).
  // Only this test's own email: by its exact subject, written since the test started.
  const subject = `New captain application to check: ${invite.barangay}, ${invite.city}`;
  const notices = async () => (await outboxFor(ADMINS, started)).filter((m) => m.subject === subject);
  await expect.poll(async () => (await notices()).length).toBe(1);
  const [notice] = await notices();
  expect(notice!.text).toContain("/en/admin/login");
  for (const secret of [invite.fullName, email, invite.code]) {
    expect(notice!.text).not.toContain(secret);
    expect(notice!.html).not.toContain(secret);
  }

  // My application: waiting, with what was sent.
  await page.getByRole("link", { name: "See my application" }).click();
  await expect(page).toHaveURL(/\/en\/captain\/application$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sent for checking." })).toBeVisible();
  await expect(page.getByText(/^Sent on /)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Government ID (required)" })).toContainText("Sent · JPG");
  await expect(page.getByRole("listitem").filter({ hasText: "Oath of office (optional)" })).toContainText("Sent · PDF");
  await expect(page.getByRole("listitem").filter({ hasText: "Certificate of proclamation (optional)" })).toContainText("Not sent");
  expect(await fits(page)).toBe(true);

  // Back at the join: already sent.
  await page.goto("/en/join");
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeVisible();
});

test("a file 23 hours old must be uploaded again, also after a reload", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the rule doesn't depend on the screen");
  const { invite } = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);
  await uploadId(page);
  await ageApplicationFiles(invite.code, 23.5);

  await tick(page).check();
  await send(page).click();
  await expect(alert(page)).toHaveText("Some files are too old to send. Upload them again: Government ID.", { timeout: 30_000 });
  await expect(row(page, "Government ID")).toContainText("Too old to send. Upload it again.");
  expect((await joinedApplication(invite.code))?.application_status).toBe("unfinished");

  // Coming back later: the page starts with each document's state.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeVisible({ timeout: 30_000 });
  await expect(row(page, "Government ID")).toContainText("Too old to send. Upload it again.");
  await uploadId(page);
  await tick(page).check();
  await send(page).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });
  expect(await applicationDocuments(invite.code)).toHaveLength(1);
});

test("signing in later finishes the application, then shows My application", async ({ page }, info) => {
  test.skip(info.project.name === "phone-430", "desktop and the smallest phone");
  const { invite, email } = await seedCaptainInvite();
  const account = await joinToDocuments(page, invite.code);
  await uploadId(page);
  await page.getByRole("button", { name: "Sign out for now" }).click();
  await expect(page).toHaveURL(/\/en$/, { timeout: 30_000 });

  // A later day: the sign-in page leads back to the documents, with the ID kept.
  await page.goto("/en/sign-in");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("verified");
  expect(await fits(page)).toBe(true);
  account.lastCode = await signInWithAuthenticator(page, email, account);
  await expect(page).toHaveURL(/\/en\/join$/, { timeout: 30_000 });
  await expect(row(page, "Government ID")).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await tick(page).check();
  await send(page).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });

  // Signing out and in again now leads to My application.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/en$/, { timeout: 30_000 });
  await signInWithAuthenticator(page, email, account);
  await expect(page).toHaveURL(/\/en\/captain\/application$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Sent for checking." })).toBeVisible();
});

test("My application while unfinished, and a signed-out visit goes to the sign-in", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one size is enough");
  const { invite } = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);
  await page.goto("/en/captain/application");
  await expect(page.getByRole("heading", { level: 1, name: "Finish your application." })).toBeVisible();
  await expect(page.getByText("Documents missing")).toBeVisible();
  await page.getByRole("link", { name: "Upload your documents" }).click();
  await expect(page.getByRole("heading", { name: "Show you're the captain." })).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Sign out for now" }).click();
  await expect(page).toHaveURL(/\/en$/, { timeout: 30_000 });
  await page.goto("/en/captain/application");
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});
