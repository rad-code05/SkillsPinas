import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type FileChooser, type Locator, type Page } from "@playwright/test";
import tl from "../messages/tl.json";
import { captainTestEmail, deleteClerkUsers, localStack } from "./helpers/accounts";
import { authenticatorCode, nextAuthenticatorCode, readAuthenticatorKey } from "./helpers/admin-sign-in";
import { deleteApplicationFiles, deleteSeededInvite, joinedApplication, seedInvite, testIp, type SeededInvite } from "./helpers/invites";
import { joinPassword } from "./helpers/join";

// Slice 2.2.5 (story 2.2, #45): the whole captain join with the keyboard only, in
// Tagalog, on desktop: Tab to each control, type, Enter on buttons and on the file
// picker, Space on the tick boxes. No click anywhere. Texts come from tl.json, so a
// changed translation changes the test with it.

test.describe.configure({ timeout: 240_000 });

const t = {
  invite: tl.JoinCaptain.found.title,
  continue: tl.JoinCaptain.found.continue,
  passwordTitle: tl.JoinCaptain.password.title,
  password: tl.JoinCaptain.password.label,
  createAccount: tl.JoinCaptain.password.submit,
  authenticatorTitle: tl.JoinCaptain.authenticator.title,
  code: tl.TwoStepSetup.setup.label,
  turnOn: tl.TwoStepSetup.setup.submit,
  backupTitle: tl.JoinCaptain.backup.title,
  saved: tl.TwoStepSetup.backup.confirm,
  backupContinue: tl.TwoStepSetup.backup.submit,
  confirmTitle: tl.JoinCaptain.confirm.title,
  finish: tl.JoinCaptain.confirm.submit,
  documentsTitle: tl.JoinCaptain.documents.title,
  upload: `${tl.JoinCaptain.documents.upload} ${tl.JoinCaptain.documents.kinds.id.title}`,
  attest: tl.JoinCaptain.documents.attest.split("{")[0].trim(),
  send: tl.JoinCaptain.documents.send,
  sentTitle: tl.JoinCaptain.sent.title,
};

const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

/** Presses Tab until `target` has the focus (the way a keyboard user gets there). */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible({ timeout: 30_000 });
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target, "reachable with Tab").toBeFocused();
}

// A string name matches part of the accessible name (the title ends with a styled full stop).
const heading = (page: Page, title: string) => page.getByRole("heading", { name: title });

let made: { invite: SeededInvite; email: string } | undefined;
test.afterEach(async () => {
  if (!made) return;
  const { invite, email } = made;
  made = undefined;
  try {
    await deleteApplicationFiles(invite.code, localStack());
    await deleteSeededInvite(invite);
  } finally {
    await deleteClerkUsers(email);
  }
});

test("the whole join with the keyboard only, in Tagalog", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard use: desktop");
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  made = { invite, email };

  await setupClerkTestingToken({ page });
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
  await page.goto(`/tl/join#code=${invite.code}`);
  await expect(heading(page, t.invite)).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: t.continue }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.passwordTitle)).toBeFocused({ timeout: 30_000 });
  await tabTo(page, page.getByLabel(t.password, { exact: true }));
  await page.keyboard.type(joinPassword());
  await tabTo(page, page.getByRole("button", { name: t.createAccount }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.authenticatorTitle)).toBeFocused({ timeout: 30_000 });
  const key = await readAuthenticatorKey(page);
  const setupCode = authenticatorCode(key);
  await tabTo(page, page.getByLabel(t.code));
  await page.keyboard.type(setupCode);
  await tabTo(page, page.getByRole("button", { name: t.turnOn }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.backupTitle)).toBeFocused({ timeout: 30_000 });
  await expect(page.getByRole("list", { name: tl.TwoStepSetup.backup.heading }).getByRole("listitem")).not.toHaveCount(0);
  const saved = page.getByRole("checkbox", { name: t.saved });
  await tabTo(page, saved);
  await page.keyboard.press("Space");
  await expect(saved).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: t.backupContinue }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.confirmTitle)).toBeFocused({ timeout: 30_000 });
  await tabTo(page, page.getByLabel(t.code));
  await page.keyboard.type(await nextAuthenticatorCode(key, setupCode));
  await tabTo(page, page.getByRole("button", { name: t.finish }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.documentsTitle)).toBeFocused({ timeout: 30_000 });
  // Listening starts before the Tab presses: Playwright turns on file-chooser
  // interception asynchronously, and a key press right after could beat it
  // (the picker opened, but no event, about 1 run in 3).
  const choosers: FileChooser[] = [];
  page.on("filechooser", (chooser) => choosers.push(chooser));
  await tabTo(page, page.getByLabel(t.upload));
  // A held Enter (two key repeats) opens one picker, not three (2.2.5's design check).
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect.poll(() => choosers.length, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 300))));
  expect(choosers).toHaveLength(1);
  await choosers[0]!.setFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByRole("listitem").filter({ has: page.getByText(tl.JoinCaptain.documents.kinds.id.title, { exact: true }) })).toContainText(
    `${tl.JoinCaptain.documents.uploaded} · JPG`,
    { timeout: 30_000 },
  );

  const attest = page.getByRole("checkbox", { name: new RegExp(`^${t.attest}`) });
  await tabTo(page, attest);
  await page.keyboard.press("Space");
  await expect(attest).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: t.send }));
  await page.keyboard.press("Enter");

  await expect(heading(page, t.sentTitle)).toBeFocused({ timeout: 30_000 });
  expect((await joinedApplication(invite.code))?.application_status).toBe("awaiting_check");
});
