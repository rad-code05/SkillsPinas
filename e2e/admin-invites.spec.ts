import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";
import { codeMatchesStoredHash, deleteInvites, inviteRow, outboxFor } from "./helpers/invites";

// Story 2.1 (#44), slice 2.1.0: the admin invites a captain (canvas AdminInvites,
// phase=2). Email goes to the fake outbox (src/server/email/fake.ts), never a real
// mailbox. Each screen size invites for its own barangay, because the three run
// in parallel and a barangay allows one open invite.

const BARANGAY: Record<string, string> = { desktop: "Lipata", "phone-360": "Taft", "phone-430": "Trinidad" };
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;

/**
 * The invite card's error line. Scoped to the card: Next keeps the login page
 * alive but hidden after sign-in, with its own (empty) form alert.
 */
const formAlert = (page: Page) => page.locator("section").filter({ has: page.getByRole("button", { name: /Send invite|Ipadala ang imbitasyon/ }) }).getByRole("alert");

async function expectFits(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** Picks a barangay in the picker: types its name, then chooses its row. */
async function pickBarangay(page: Page, name: string, searchLabel: RegExp) {
  await page.getByRole("searchbox", { name: searchLabel }).fill(name);
  const row = page.getByRole("radiogroup", { name: searchLabel }).locator("label").filter({ has: page.getByText(name, { exact: true }) });
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(row.getByRole("radio")).toBeChecked();
  return row;
}

test.describe("admin invites a captain", () => {
  let admin: TestAccount | undefined;
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async () => {
    admin = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    // Invites keep their creator (audit), so they go before the test admin does.
    if (admin) await deleteInvites({ createdBy: admin.userId });
    await deleteTestAccount(admin);
  });

  test("invite form → email with code and join link → saved as Sent → second invite refused", async ({ page }, info) => {
    const barangay = BARANGAY[info.project.name];
    await deleteInvites({ barangay }); // leftovers from an earlier crashed run
    const email = `e2e-captain-${info.project.name}-${Date.now()}@example.com`;

    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);

    // AdminBar (phase 2): Barangays and Invites; the console has an Invites card.
    const adminNav = page.getByRole("navigation", { name: "Admin" });
    await expect(adminNav.getByRole("link")).toHaveText(["Barangays", "Invites"]);
    await expect(page.getByRole("heading", { name: "Invites" })).toBeVisible();
    await adminNav.getByRole("link", { name: "Invites" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/invites$/);
    await expect(page.getByRole("heading", { name: "Invite a captain." })).toBeVisible();
    await expect(adminNav.getByRole("link", { name: "Invites" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Call the captain to confirm this email before sending.")).toBeVisible();
    await expectFits(page);

    // Nothing filled: the first missing field is named and marked.
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText("Enter the captain’s full name.");
    await expect(page.getByLabel("Captain’s full name")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Captain’s full name").fill("  E2E   Captain ");
    await page.getByLabel("Email", { exact: true }).fill("not-an-email");
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText("Enter a valid email, like juan@gmail.com.");
    // Typed values survive an error.
    await expect(page.getByLabel("Captain’s full name")).toHaveValue("  E2E   Captain ");

    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText("Pick the barangay.");

    // The picker: 7 barangays are called San Isidro, and San Isidro is also a town;
    // the barangays of that name come first, and the city narrows it.
    const searchLabel = /^Barangay \(Surigao del Norte\)/;
    const radios = page.getByRole("radiogroup", { name: searchLabel }).getByRole("radio");
    await page.getByRole("searchbox", { name: searchLabel }).fill("san isidro");
    await expect(radios).toHaveCount(8);
    // Editing dismisses the old error and its red border.
    await expect(formAlert(page)).toHaveCount(0);
    await expect(page.getByRole("searchbox", { name: searchLabel })).not.toHaveAttribute("aria-invalid");
    for (let i = 0; i < 7; i++) await expect(radios.nth(i)).toHaveAccessibleName(/^San Isidro /);
    // Keyboard: Tab into the list, arrow down; the list stays as it is (WCAG 3.2.2).
    await page.getByRole("searchbox", { name: searchLabel }).focus();
    await page.keyboard.press("Tab");
    await expect(radios.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(radios.nth(1)).toBeChecked();
    await expect(radios).toHaveCount(8);
    await page.keyboard.press("ArrowDown");
    await expect(radios.nth(2)).toBeChecked();
    // The focused, selected (night) row shows a white ring, never coral (decision 2026-12-14).
    const ring = await radios.nth(2).locator("xpath=..").evaluate((el) => {
      const style = getComputedStyle(el);
      return { style: style.outlineStyle, color: style.outlineColor };
    });
    expect(ring).toEqual({ style: "solid", color: "rgb(255, 255, 255)" });
    await page.getByRole("searchbox", { name: searchLabel }).fill("san isidro placer");
    await expect(radios).toHaveCount(1);
    const row = await pickBarangay(page, barangay, searchLabel);
    await expect(row).toContainText("No captain yet");

    // Language of the email: Tagalog.
    await page.getByText("Tagalog", { exact: true }).click();
    await expectFits(page);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Invite emailed" })).toHaveText(
      `Invite emailed to ${email} in Tagalog. It works for 7 days.`,
    );
    // The form is cleared for the next invite.
    await expect(page.getByLabel("Captain’s full name")).toHaveValue("");

    // The email: in Tagalog, with the code and the join link (code after #).
    await expect.poll(async () => (await outboxFor(email)).length).toBe(1);
    const [message] = await outboxFor(email);
    expect(message.subject).toContain(barangay);
    expect(message.text).toContain("Magandang araw, E2E Captain,");
    const code = message.text.match(/: ([A-Z2-9]{10})\n/)?.[1] ?? "";
    expect(code).toMatch(CODE);
    expect(message.text).toContain(`/tl/join#code=${code}`);
    expect(message.html).toContain(code);
    expect(message.idempotencyKey).toMatch(/^captain-invite\/[0-9a-f-]{36}$/);
    // The emailed code is the one the database stored (as its hash): what 2.2 checks.
    expect(await codeMatchesStoredHash(email, code)).toBe(true);
    expect(await codeMatchesStoredHash(email, "ABCDEFGHJK")).toBe(false);

    // Saved as Sent, by this admin, in Tagalog.
    const saved = await inviteRow(email);
    expect(saved).toMatchObject({ status: "sent", created_by: admin!.userId, language: "tl" });
    expect(saved.sent_at).not.toBeNull();

    // The picker now says so, and a second invite for the barangay is refused.
    await expect((await pickBarangay(page, barangay, searchLabel))).toContainText("Invite sent");
    await page.getByLabel("Captain’s full name").fill("Someone Else");
    await page.getByLabel("Email", { exact: true }).fill(`other-${email}`);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText(`${barangay} already has an open invite. Resend or revoke it in Sent invites.`);
    expect(await outboxFor(`other-${email}`)).toEqual([]);
  });

  test("a failed email leaves the invite Not sent (in Tagalog)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one size is enough for the failure path");
    const barangay = "Nonoc";
    await deleteInvites({ barangay });
    // The outbox fake refuses @fail.invalid, like a provider error.
    const email = `e2e-captain-${Date.now()}@fail.invalid`;

    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/tl/admin/invites");
    await expect(page.getByRole("heading", { name: "Mag-imbita ng kapitan." })).toBeVisible();

    await page.getByLabel("Buong pangalan ng kapitan").fill("E2E Captain");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await pickBarangay(page, barangay, /^Barangay \(Surigao del Norte\)/);
    await page.getByRole("button", { name: "Ipadala ang imbitasyon" }).click();
    await expect(formAlert(page)).toHaveText(
      `Na-save ang imbitasyon, pero hindi naipadala ang email sa ${email}. Makikita itong Hindi naipadala; ipadala ulit mula sa Mga naipadalang imbitasyon.`,
    );
    expect(await inviteRow(email)).toMatchObject({ status: "not_sent", sent_at: null });
    await expect(await pickBarangay(page, barangay, /^Barangay \(Surigao del Norte\)/)).toContainText("Hindi naipadala ang imbitasyon");
  });
});
