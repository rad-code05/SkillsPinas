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
import { joinToDocuments, signInWithAuthenticator } from "./helpers/join";

// Slice 2.3.2 (story 2.3, #46): the admin activates a barangay (canvas AdminBarangays:
// the tick "Office confirmed with DILG on" with its date, then "Activate barangay"),
// the captain gets an email, and the captain's own screens follow: My application's
// activated state, /join and /sign-in lead there.

test.describe.configure({ timeout: 300_000 });
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "edge cases: desktop only");

const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

let adminAccount: TestAccount | undefined;
const contexts: BrowserContext[] = [];
let sent: SentApplication | undefined;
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
  await deleteSentApplication(sent, localStack());
  sent = undefined;
  await deleteTestAccount(adminAccount);
  adminAccount = undefined;
});

/** Today in Manila, and `days` before it, as a date field takes them. */
function manilaDay(daysAgo = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// Ours, not Next's route announcer (also role="alert").
const alert = (page: Page) => page.locator("main [role=alert]");
// Exact names: the hints are descriptions, not part of the name (2.3.2 review).
const tick = (page: Page) => page.getByRole("checkbox", { name: "Office confirmed with DILG on", exact: true });
const activate = (page: Page) => page.getByRole("button", { name: "Activate barangay" });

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

test("activate: the DILG tick and date first, then the record, the captain's email and the captain's activated screens", async ({ page }, info) => {
  const started = Date.now();
  const email = captainTestEmail();
  const invite = await seedInvite({ email });
  joined.push({ invite, email });

  // The captain joins and sends the application.
  const account = await joinToDocuments(page, invite.code);
  await page.getByLabel(/^Upload(ed)? Government ID/).first().setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByRole("listitem").filter({ has: page.getByText("Government ID", { exact: true }) })).toContainText("Uploaded · JPG", { timeout: 30_000 });
  await page.getByRole("checkbox", { name: /The information is true and I am the current barangay captain of / }).check();
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByRole("heading", { name: "Sent for checking." })).toBeFocused({ timeout: 30_000 });

  // The admin opens the application.
  const { barangayId } = await applicationIds(invite.code);
  const tab = await adminPage(page, info);
  await tab.goto(`/en/admin/barangays/${barangayId}`);
  const main = tab.getByRole("main");
  await expect(main.getByText("Awaiting check", { exact: true })).toBeVisible();
  await expect(main.getByText("Open each document, confirm the office with DILG, then activate. Or return it with reasons; the captain gets an email each time.")).toBeVisible();
  await expect(tick(tab)).toHaveAccessibleDescription(/^Required\. Call or email the DILG city office/);
  await expect(tab.getByLabel("Date confirmed", { exact: true })).toHaveAccessibleDescription("Today or up to 60 days back.");
  await expect(tab.getByLabel("Date confirmed")).toHaveAttribute("max", manilaDay());
  await expect(tab.getByLabel("Date confirmed")).toHaveAttribute("min", manilaDay(60));
  expect(await fits(tab)).toBe(true);

  // Refused in the page first: no tick, then no date.
  await activate(tab).click();
  await expect(alert(tab)).toHaveText("Tick “Office confirmed with DILG” before you activate.");
  await expect(tick(tab)).toHaveAttribute("aria-invalid", "true");
  await tick(tab).check();
  await expect(alert(tab)).toHaveCount(0);
  await activate(tab).click();
  await expect(alert(tab)).toHaveText("Enter the date DILG confirmed the office.");
  await expect(tab.getByLabel("Date confirmed")).toHaveAttribute("aria-invalid", "true");
  expect(await joinedApplication(invite.code)).toMatchObject({ application_status: "awaiting_check" });

  await tab.getByLabel("Date confirmed").fill(manilaDay(2));
  await activate(tab).click();
  await expect(main.getByRole("status").filter({ hasText: "Activated. The captain was emailed." })).toBeVisible({ timeout: 30_000 });
  // The form (and its focused button) is gone: the answer takes focus.
  await expect(main.getByRole("status").filter({ hasText: "Activated. The captain was emailed." })).toBeFocused();
  await expect(main.getByText(/^Activated by E2E Admin on .+ · DILG confirmed on .+$/)).toBeVisible();
  await expect(main.getByText(/^Captain role started .+\. The captain can set up the barangay page\.$/)).toBeVisible();
  await expect(main.getByText("Activated · setting up", { exact: true })).toBeVisible();
  const steps = main.getByRole("list", { name: "Steps" }).getByRole("listitem");
  await expect(steps.nth(1)).toContainText("Checked and activated · done");
  await expect(tick(tab)).toHaveCount(0);
  await expect(activate(tab)).toHaveCount(0);
  expect(await fits(tab)).toBe(true);
  expect(await joinedApplication(invite.code)).toMatchObject({ application_status: "activated" });

  // The captain's email: the barangay and a sign-in link, nothing from the documents.
  const mails = (await outboxFor(email, started)).filter((m) => m.subject === `${invite.barangay} is activated on SkillsPinas`);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.text).toContain("/en/sign-in");
  expect(mails[0]!.text).toContain(invite.city);
  expect(mails[0]!.text + mails[0]!.html).not.toMatch(/Government ID|id\.jpg|proof-of-office/);

  // The captain: My application shows the activated state.
  await page.goto("/en/captain/application");
  await expect(page.getByRole("heading", { level: 1, name: `${invite.barangay} is activated.` })).toBeVisible();
  await expect(page.getByText("Activated", { exact: true })).toBeVisible();
  await expect(page.getByRole("banner")).toContainText("Barangay captain");
  await expect(page.getByRole("heading", { name: "Next: set up your barangay page." })).toBeVisible();
  expect(await fits(page)).toBe(true);

  // The join has nothing left: straight to My application.
  await page.goto("/en/join");
  await expect(page).toHaveURL(/\/en\/captain\/application$/, { timeout: 30_000 });

  // Signed out and back in: the general sign-in leads to My application.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).not.toHaveURL(/\/captain\//, { timeout: 30_000 });
  await signInWithAuthenticator(page, email, account);
  await expect(page).toHaveURL(/\/en\/captain\/application$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: `${invite.barangay} is activated.` })).toBeVisible();
});

test("a date out of range, the email failing, and an application another admin decided first", async ({ page }, info) => {
  desktopOnly(info);
  // The outbox refuses @fail.invalid, like a provider error.
  sent = await seedSentApplication(localStack(), { email: `e2e-captain-${Date.now()}@fail.invalid` });
  const tab = await adminPage(page, info);
  await tab.goto(`/en/admin/barangays/${sent.barangayId}`);
  await tick(tab).check();

  // More than 60 days back: the database refuses it (the field's own limits aside).
  await tab.getByLabel("Date confirmed").fill(manilaDay(61));
  await activate(tab).click();
  await expect(alert(tab)).toHaveText("Enter a date from today back to 60 days ago.", { timeout: 30_000 });
  // The tick and the date stay as typed.
  await expect(tick(tab)).toBeChecked();
  await expect(tab.getByLabel("Date confirmed")).toHaveValue(manilaDay(61));

  // Today: activated, but the captain's email can't go out.
  await tab.getByLabel("Date confirmed").fill(manilaDay());
  await activate(tab).click();
  await expect(alert(tab)).toHaveText("Activated, but the email to the captain couldn't be sent. Send it again below, or tell them by phone.", { timeout: 30_000 });
  await expect(tab.getByText("Activated · setting up", { exact: true })).toBeVisible();

  // "Send the email again" (slice 2.3.3): still refused, then the address is fixed and it goes.
  const started = Date.now();
  await expect(tab.getByText("The email to the captain wasn't sent.")).toBeVisible();
  await tab.getByRole("button", { name: "Send the email again" }).click();
  await expect(alert(tab).filter({ hasText: "The email couldn't be sent." })).toBeFocused({ timeout: 30_000 });
  const fixed = `e2e-captain-${Date.now()}@example.com`;
  await setApplicationEmail(sent!.applicationId, fixed);
  await tab.getByRole("button", { name: "Send the email again" }).click();
  await expect(tab.getByRole("main").getByRole("status").filter({ hasText: "The email to the captain was sent." })).toBeFocused({ timeout: 30_000 });
  await expect(tab.getByRole("button", { name: "Send the email again" })).toHaveCount(0);
  const mails = (await outboxFor(fixed, started)).filter((m) => m.subject === `${sent!.barangay} is activated on SkillsPinas`);
  expect(mails).toHaveLength(1);

  // Another application, returned by another admin while this one has it open.
  await deleteSentApplication(sent, localStack());
  sent = await seedSentApplication(localStack());
  await tab.goto(`/en/admin/barangays/${sent.barangayId}`);
  await tick(tab).check();
  await tab.getByLabel("Date confirmed").fill(manilaDay());
  await setApplicationStatus(sent.applicationId, "returned");
  await activate(tab).click();
  await expect(alert(tab)).toHaveText("This application was already decided or has changed. The page now shows where it stands.", { timeout: 30_000 });
  await expect(tab.getByText("Returned", { exact: true })).toBeVisible();
  await expect(activate(tab)).toHaveCount(0);
});

test("activate by keyboard only: Space ticks, the date is typed, Enter activates (slice 2.3.3)", async ({ page }, info) => {
  desktopOnly(info);
  sent = await seedSentApplication(localStack());
  const tab = await adminPage(page, info);
  await tab.goto(`/en/admin/barangays/${sent.barangayId}`);

  await tick(tab).focus();
  await tab.keyboard.press("Space");
  await expect(tick(tab)).toBeChecked();
  await tab.keyboard.press("Tab");
  await expect(tab.getByLabel("Date confirmed")).toBeFocused();
  // The date's segment order follows the machine's own locale (not the browser
  // context's), so the value goes in with fill() while the field has the keyboard focus;
  // everything else is Tab, Space and Enter.
  await tab.getByLabel("Date confirmed").fill(manilaDay());
  await expect(tab.getByLabel("Date confirmed")).toBeFocused();
  await expect(tab.getByLabel("Date confirmed")).toHaveValue(manilaDay());
  await tab.keyboard.press("Enter");
  await expect(tab.getByRole("main").getByRole("status").filter({ hasText: "Activated. The captain was emailed." })).toBeFocused({ timeout: 30_000 });
  await expect(tab.getByText("Activated · setting up", { exact: true })).toBeVisible();
});
