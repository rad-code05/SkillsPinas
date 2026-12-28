import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";
import { addResendEvents, codeMatchesStoredHash, deleteInvites, inviteEvents, inviteRow, outboxFor } from "./helpers/invites";

// Story 2.1 (#44), slices 2.1.0 and 2.1.1: the admin invites a captain, then
// resends or revokes from the sent-invites list (canvas AdminInvites, phase=2). Email goes to the fake outbox (src/server/email/fake.ts), never a real
// mailbox. Each screen size invites for its own barangay, because the three run
// in parallel and a barangay allows one open invite.

const BARANGAY: Record<string, string> = { desktop: "Lipata", "phone-360": "Taft", "phone-430": "Trinidad" };
/** Slice 2.1.1's resend and revoke test, one barangay per screen size. */
const RESEND_BARANGAY: Record<string, string> = { desktop: "Cagniog", "phone-360": "Day-asan", "phone-430": "Canlanipa" };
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

/** The sent-invites row (table row, or card on a phone) for this email: only the visible one. */
const inviteRowFor = (page: Page, email: string) =>
  page.locator("tr:visible, li:visible").filter({ has: page.getByText(email, { exact: true }) });

/** The message above the list after a resend or revoke. */
const listMessage = (page: Page) => page.locator('[role="status"][data-focus="message"]');

/** Fills and sends the invite form; returns when the answer shows. */
async function sendInvite(page: Page, a: { name: string; email: string; barangay: string }) {
  await page.getByLabel("Captain's full name").fill(a.name);
  await page.getByLabel("Email", { exact: true }).fill(a.email);
  await pickBarangay(page, a.barangay, /^Barangay \(Surigao del Norte\)/);
  await page.getByRole("button", { name: "Send invite" }).click();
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
    await expect(formAlert(page)).toHaveText("Enter the captain's full name.");
    await expect(page.getByLabel("Captain's full name")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Captain's full name").fill("  E2E   Captain ");
    await page.getByLabel("Email", { exact: true }).fill("not-an-email");
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText("Enter a valid email, like juan@gmail.com.");
    // Typed values survive an error.
    await expect(page.getByLabel("Captain's full name")).toHaveValue("  E2E   Captain ");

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
      `Invite emailed to ${email} in Tagalog. It works for 7 days. They start at the join page.`,
    );
    // Slice 2.2.0: "the join page" opens the captain join in the admin's language.
    await expect(page.getByRole("status").getByRole("link", { name: "the join page" })).toHaveAttribute("href", "/en/join");
    // The form is cleared for the next invite.
    await expect(page.getByLabel("Captain's full name")).toHaveValue("");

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
    await page.getByLabel("Captain's full name").fill("Someone Else");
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
    // Slice 2.1.1: "Mga naipadalang imbitasyon" in the message leads to the list.
    await formAlert(page).getByRole("link", { name: "Mga naipadalang imbitasyon" }).click();
    await expect(page.getByRole("heading", { name: "Mga naipadalang imbitasyon" })).toBeFocused();
    await expect(await pickBarangay(page, barangay, /^Barangay \(Surigao del Norte\)/)).toContainText("Hindi naipadala ang imbitasyon");
    const row = inviteRowFor(page, email);
    await expect(row.getByText("Hindi naipadala", { exact: true })).toBeVisible();
    // A Not sent invite can be resent; the fake refuses this address again, so it stays Not sent.
    await row.getByRole("button", { name: "Ipadala ulit ang imbitasyon para kay E2E Captain" }).click();
    await page.getByRole("button", { name: "Ipadala ang bagong code" }).click();
    await expect(listMessage(page)).toHaveText(
      `Na-save ang bagong code, pero hindi naipadala ang email sa ${email}. Makikita itong Hindi naipadala; subukan ulit ang Ipadala ulit.`,
    );
    await expect(listMessage(page)).toBeFocused();
    expect(await inviteRow(email)).toMatchObject({ status: "not_sent", sent_at: null });
    expect((await inviteEvents(email)).map((e) => e.action)).toEqual(["created", "resent"]);
  });

  test("sent invites: the list, resend and revoke, each confirmed by keyboard (slice 2.1.1)", async ({ page }, info) => {
    const barangay = RESEND_BARANGAY[info.project.name];
    await deleteInvites({ barangay });
    const email = `e2e-resend-${info.project.name}-${Date.now()}@example.com`;

    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/en/admin/invites");
    await sendInvite(page, { name: "Resend Captain-Test", email, barangay });
    await expect(page.getByRole("status").filter({ hasText: "Invite emailed" })).toBeVisible();
    await expect.poll(async () => (await outboxFor(email)).length).toBe(1);
    const firstCode = (await outboxFor(email))[0].text.match(/: ([A-Z2-9]{10})\n/)?.[1] ?? "";

    // The list: name, email, barangay and city, sent, expires, status.
    await expect(page.getByRole("heading", { name: "Sent invites" })).toBeVisible();
    const row = inviteRowFor(page, email);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Resend Captain-Test");
    await expect(row).toContainText(barangay);
    await expect(row).toContainText("City of Surigao");
    await expect(row.getByText("Sent", { exact: true })).toBeVisible();
    await expectFits(page);

    // Resend by keyboard: Enter opens the question and moves focus to it; Escape
    // closes it and puts focus back on the button.
    const resend = row.getByRole("button", { name: "Resend the invite for Resend Captain-Test" });
    await resend.focus();
    await page.keyboard.press("Enter");
    const question = page.getByText("Send Resend Captain-Test a new code? The old code stops working and the new one lasts 7 days.").locator("visible=true");
    await expect(question).toBeFocused();
    await expect(resend).toHaveAttribute("aria-expanded", "true");
    await expectFits(page);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(resend).toBeFocused();
    expect(await outboxFor(email)).toHaveLength(1);

    await page.keyboard.press("Enter");
    await expect(question).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Send new code" }).locator("visible=true")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(listMessage(page)).toHaveText(`New code emailed to ${email} in English. It works for 7 days; the old code no longer works.`);
    await expect(listMessage(page)).toBeFocused();

    // A second email with a new code and its own idempotency key; only the new code works now.
    await expect.poll(async () => (await outboxFor(email)).length).toBe(2);
    const [first, second] = await outboxFor(email);
    const newCode = second.text.match(/: ([A-Z2-9]{10})\n/)?.[1] ?? "";
    expect(newCode).toMatch(CODE);
    expect(newCode).not.toBe(firstCode);
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(await codeMatchesStoredHash(email, newCode)).toBe(true);
    expect(await codeMatchesStoredHash(email, firstCode)).toBe(false);
    expect(await inviteRow(email)).toMatchObject({ status: "sent" });

    // Revoke, confirmed by keyboard: the code stops working, the row says Revoked
    // and has no actions, and the barangay can be invited again.
    const revoke = row.getByRole("button", { name: "Revoke the invite for Resend Captain-Test" });
    await revoke.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Revoke the invite for Resend Captain-Test? The code stops working at once.").locator("visible=true")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Revoke invite" }).locator("visible=true")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(listMessage(page)).toHaveText("Invite revoked. Its code no longer works.");
    await expect(row.getByText("Revoked", { exact: true })).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
    expect(await inviteRow(email)).toMatchObject({ status: "revoked" });
    await expect(await pickBarangay(page, barangay, /^Barangay \(Surigao del Norte\)/)).toContainText("No captain yet");

    // Who did what, and when: all by this admin.
    const events = await inviteEvents(email);
    expect(events.map((e) => e.action)).toEqual(["created", "resent", "revoked"]);
    expect(new Set(events.map((e) => e.admin_id))).toEqual(new Set([admin!.userId]));
  });

  test("the province choice: Bukidnon's test barangay, labelled, and an invite to it (slice 2.2.7)", async ({ page }, info) => {
    const SDN = "1606700000";
    const BUKIDNON = "1001300000";
    const TEST_BARANGAY = "Masagana-Test";
    // Only phone 360 sends: there is one test barangay, one open invite per barangay, and
    // the screen sizes run in parallel (desktop's send is covered by the Lipata test). The
    // others check the choice and label (user, 2026-12-22).
    const sends = info.project.name === "phone-360";
    if (sends) await deleteInvites({ barangay: TEST_BARANGAY }); // leftovers, and any invite made there by hand locally
    const email = `e2e-test-place-${info.project.name}-${Date.now()}@example.com`;

    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/en/admin/invites");

    // Default: the first province with real places, although Bukidnon sorts first.
    const province = page.getByRole("combobox", { name: "Province" });
    await expect(province).toHaveValue(SDN);
    await expect(province.getByRole("option")).toHaveText(["Bukidnon", "Surigao del Norte"]);
    await expect(page.getByRole("searchbox", { name: /^Barangay \(Surigao del Norte\)/ })).toBeVisible();

    // What was typed stays when the province changes; the picker shows Bukidnon's one test barangay.
    await page.getByLabel("Captain's full name").fill("E2E Test Captain");
    await page.getByLabel("Email", { exact: true }).fill(email);
    // A barangay picked in the old province never carries over (2.2.7 review).
    await pickBarangay(page, "Lipata", /^Barangay \(Surigao del Norte\)/);
    await province.selectOption({ label: "Bukidnon" });
    await expect(page).toHaveURL(new RegExp(`/en/admin/invites\\?province=${BUKIDNON}$`));
    const bukidnon = /^Barangay \(Bukidnon\)/;
    const rows = page.getByRole("radiogroup", { name: bukidnon }).locator("label");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(TEST_BARANGAY);
    await expect(rows.first()).toContainText("Bagong Pag-asa-Test · No captain yet");
    await expect(rows.first().getByText("Test", { exact: true })).toBeVisible();
    // A polite status says the new list is in (slice 2.3.0: aria-busy alone isn't read out).
    await expect(page.getByRole("status").filter({ hasText: "Showing barangays in Bukidnon" })).toHaveCount(1);
    await expect(page.getByLabel("Captain's full name")).toHaveValue("E2E Test Captain");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
    await expect(page.getByRole("radiogroup", { name: bukidnon }).getByRole("radio", { checked: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(formAlert(page)).toHaveText("Pick the barangay.");
    await expectFits(page);

    // The language switch keeps the province; the label is translated.
    await page.getByRole("link", { name: "Tagalog" }).click();
    await expect(page).toHaveURL(new RegExp(`/tl/admin/invites\\?province=${BUKIDNON}$`));
    await expect(page.getByRole("radiogroup", { name: bukidnon }).getByText("Pagsubok", { exact: true })).toBeVisible();
    await expectFits(page);

    // An unknown province code gets the default.
    await page.goto("/en/admin/invites?province=9999999999");
    await expect(province).toHaveValue(SDN);

    // Keyboard (wider screens; phones use the native picker): quick arrow presses on the
    // closed select make one navigation, 400 ms after the last (slice 2.3.0).
    if (page.viewportSize()!.width > 480) {
      await page.goto("/en/admin/invites");
      let navigations = 0;
      page.on("request", (r) => {
        const h = r.headers();
        if (h["rsc"] === "1" && !h["next-router-prefetch"] && new URL(r.url()).pathname.endsWith("/admin/invites")) navigations++;
      });
      await province.focus();
      await page.keyboard.press("ArrowUp"); // Bukidnon
      await page.keyboard.press("ArrowDown"); // Surigao del Norte
      await page.keyboard.press("ArrowUp"); // Bukidnon
      await expect(page).toHaveURL(new RegExp(`/en/admin/invites\\?province=${BUKIDNON}$`));
      await expect(page.getByRole("status").filter({ hasText: "Showing barangays in Bukidnon" })).toHaveCount(1);
      await page.waitForTimeout(800); // longer than the delay: no second navigation follows
      expect(navigations, "three arrow presses, one navigation").toBe(1);
      await expect(province).toBeFocused();
    }

    if (!sends) return;
    await page.goto(`/en/admin/invites?province=${BUKIDNON}`);
    const since = Date.now();
    await page.getByLabel("Captain's full name").fill("E2E Test Captain");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await pickBarangay(page, TEST_BARANGAY, bukidnon);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("status").filter({ hasText: email })).toBeVisible();

    // Saved and emailed (the local fake outbox), to the test barangay.
    await expect.poll(async () => (await outboxFor(email, since)).length).toBe(1);
    const [message] = await outboxFor(email, since);
    expect(message.subject).toBe(`Your SkillsPinas invite: captain of ${TEST_BARANGAY}`);
    expect(await inviteRow(email)).toMatchObject({ status: "sent", created_by: admin!.userId });
    await expect(inviteRowFor(page, email)).toContainText(TEST_BARANGAY);
    // Sent invites label it too (slice 2.3.0).
    await expect(inviteRowFor(page, email).getByText("Test", { exact: true })).toBeVisible();
    await expect(await pickBarangay(page, TEST_BARANGAY, bukidnon)).toContainText("Invite sent");
  });

  test("at most 20 invites or resends per admin per hour (slice 2.1.1)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one size is enough for the limit");
    const email = `e2e-limit-${Date.now()}@example.com`;
    await deleteInvites({ barangay: "Mabua" });
    await deleteInvites({ barangay: "Togbongon" });

    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    await page.goto("/en/admin/invites");
    await sendInvite(page, { name: "Limit Captain-Test", email, barangay: "Mabua" });
    await expect(page.getByRole("status").filter({ hasText: "Invite emailed" })).toBeVisible();
    // 1 invite + 18 resends = 19 in the last hour: the 20th still goes through.
    await addResendEvents(email, admin!.userId, 18);
    const row = inviteRowFor(page, email);
    await row.getByRole("button", { name: "Resend the invite for Limit Captain-Test" }).click();
    await page.getByRole("button", { name: "Send new code" }).locator("visible=true").click();
    await expect(listMessage(page)).toHaveText(/^New code emailed to /);
    await expect.poll(async () => (await outboxFor(email)).length).toBe(2);

    // The 21st, an invite or a resend, is refused with the translated message.
    await sendInvite(page, { name: "Second Captain-Test", email: `second-${email}`, barangay: "Togbongon" });
    await expect(formAlert(page)).toHaveText("You've sent 20 invites or new codes in the last hour. Wait a while, then try again.");
    expect(await outboxFor(`second-${email}`)).toEqual([]);

    await row.getByRole("button", { name: "Resend the invite for Limit Captain-Test" }).click();
    await page.getByRole("button", { name: "Send new code" }).locator("visible=true").click();
    await expect(listMessage(page)).toHaveText("You've sent 20 invites or new codes in the last hour. Wait a while, then try again.");
    expect(await outboxFor(email)).toHaveLength(2);
  });
});
