import { expect, test, type Page } from "@playwright/test";
import { captainTestEmail, deleteClerkUsers, localStack } from "./helpers/accounts";
import { applicationDocuments, applicationFiles, deleteApplicationFiles, deleteSeededInvite, seedInvite, type SeededInvite } from "./helpers/invites";
import { joinToDocuments } from "./helpers/join";

// Slice 2.2.2 (story 2.2, #45): the join's documents step. Each file goes from the
// browser straight to the private bucket (signed URL); the server checks its first
// bytes and records it, or deletes it. Each test makes one Clerk account (ticket).

test.describe.configure({ timeout: 180_000 });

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
  return invite;
}

// Small real files: only their first bytes matter to the check.
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const row = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("uploads real files, refuses fakes, big files and HEIC, and replaces a file", async ({ page }) => {
  const invite = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);
  await expect(page.getByText("Step 5 of 6")).toBeVisible();
  await expect(row(page, "Government ID")).toContainText("Required");
  await expect(row(page, "Oath of office")).toContainText("Optional");
  expect(await fits(page)).toBe(true);

  // A real JPG: recorded, its type from the bytes.
  await page.getByLabel("Upload Government ID").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Government ID")).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await expect(page.getByLabel("Uploaded Government ID, choose another file")).toBeAttached();
  expect((await applicationDocuments(invite.code)).map((d) => [d.kind, d.mime_type])).toEqual([["id", "image/jpeg"]]);

  // Text named .pdf: it reaches the bucket, fails the byte check and is deleted again.
  await page.getByLabel("Upload Oath of office").setInputFiles({ name: "oath.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf at all") });
  await expect(row(page, "Oath of office")).toContainText("This file isn't a real JPG, PNG or PDF, so we deleted it.", { timeout: 30_000 });
  expect(await applicationFiles(invite.code)).toHaveLength(1);

  // Refused in the browser before anything is sent: over 10 MB, HEIC, another type.
  await page.getByLabel("Upload Certificate of proclamation").setInputFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([PDF, Buffer.alloc(11 * 1024 * 1024)]),
  });
  await expect(row(page, "Certificate of proclamation")).toContainText("This file is over 10 MB.");
  await page.getByLabel("Upload Certificate of proclamation").setInputFiles({ name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: JPEG });
  await expect(row(page, "Certificate of proclamation")).toContainText("Choose a JPG or PDF, or take a screenshot.");
  await page.getByLabel("Upload Certificate of proclamation").setInputFiles({ name: "notes.docx", mimeType: "application/msword", buffer: PDF });
  await expect(row(page, "Certificate of proclamation")).toContainText("Choose a JPG, PNG or PDF file.");
  expect(await applicationFiles(invite.code)).toHaveLength(1);

  // A real PDF for the proclamation.
  await page.getByLabel("Upload Certificate of proclamation").setInputFiles({ name: "proclamation.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(row(page, "Certificate of proclamation")).toContainText("Uploaded · PDF", { timeout: 30_000 });

  // A PNG replaces the ID: one row per kind, and the old file is gone.
  const before = (await applicationDocuments(invite.code)).find((d) => d.kind === "id")!.storage_path;
  await page.getByLabel("Uploaded Government ID, choose another file").setInputFiles({ name: "id.png", mimeType: "image/png", buffer: PNG });
  await expect(row(page, "Government ID")).toContainText("Uploaded · PNG", { timeout: 30_000 });
  const docs = await applicationDocuments(invite.code);
  expect(docs.map((d) => [d.kind, d.mime_type]).sort()).toEqual([
    ["id", "image/png"],
    ["proclamation", "application/pdf"],
  ]);
  const files = await applicationFiles(invite.code);
  expect(files).toHaveLength(2);
  expect(files).not.toContain(before);
  expect(await fits(page)).toBe(true);
});

test("a failed upload offers Try again; Sign out for now ends the session", async ({ page }) => {
  const invite = await seedCaptainInvite();
  await joinToDocuments(page, invite.code);

  // The connection drops during the upload.
  await page.route("**/storage/v1/object/upload/sign/**", (route) => route.abort("internetdisconnected"));
  await page.getByLabel("Upload Government ID").setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(row(page, "Government ID")).toContainText("The upload didn't work. Check your connection and try again.", { timeout: 30_000 });
  expect(await applicationFiles(invite.code)).toEqual([]);

  // Back online: the same file again, without choosing it again.
  await page.unroute("**/storage/v1/object/upload/sign/**");
  await row(page, "Government ID").getByRole("button", { name: "Try again Government ID" }).click();
  await expect(row(page, "Government ID")).toContainText("Uploaded · JPG", { timeout: 30_000 });

  await page.getByRole("button", { name: "Sign out for now" }).click();
  await expect(page).toHaveURL(/\/en$/, { timeout: 30_000 });
  const session = (await page.context().cookies()).find((cookie) => cookie.name.startsWith("__session") && cookie.value !== "");
  expect(session).toBeUndefined();
  // The files stay for the 24 hours (the daily job deletes unfinished ones after that).
  expect(await applicationFiles(invite.code)).toHaveLength(1);
});
