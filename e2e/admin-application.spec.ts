import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, localStack, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";
import { JPEG_BYTES, deleteSentApplication, seedSentApplication, type SentApplication } from "./helpers/invites";

// Slice 2.3.1 (story 2.3, #46): the admin's application screen, read only (canvas
// AdminBarangays, on a page of its own: decision 2026-12-29). Each document opens
// through our server, which checks its first bytes (decision 2026-12-29).

// The list shows cards below 480 px (min-[480px] is the table).
const isPhone = (page: Page) => page.viewportSize()!.width < 480;

async function expectFits(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "page scrolls sideways").toBeLessThanOrEqual(page.viewportSize()!.width);
}

test.describe("admin application screen", () => {
  let admin: TestAccount | undefined;
  let app: SentApplication | undefined;
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async () => {
    admin = undefined;
    app = undefined;
    admin = await createTestAdmin();
  });

  test.afterEach(async () => {
    await deleteSentApplication(app, localStack());
    await deleteTestAccount(admin);
  });

  test("from the queue to the application: captain, email, attestation, documents, and each file opened through our server", async ({ page }) => {
    app = await seedSentApplication(localStack());
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);

    // The queue: the list filtered to Awaiting check; the seeded barangay's name opens its page.
    await page.goto("/en/admin/barangays?status=awaiting_check");
    const rows = (isPhone(page) ? page.getByRole("listitem") : page.getByRole("row")).filter({
      has: page.getByRole("link", { name: `${app.barangay}, ${app.city}`, exact: true }),
      hasText: app.city,
      visible: true,
    });
    await expect(rows).toHaveCount(1);
    await rows.getByRole("link", { name: `${app.barangay}, ${app.city}`, exact: true }).click();
    await expect(page).toHaveURL(new URL(`/en/admin/barangays/${app.barangayId}`, page.url()).href);

    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(`${app.barangay}.`);
    await expect(main.getByText(app.city, { exact: false }).first()).toBeVisible();
    await expect(main.getByText("Awaiting check", { exact: true })).toBeVisible();
    // Step 1 done, step 2 to do.
    const steps = main.getByRole("list", { name: "Steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(0)).toContainText("Captain joined · done");
    await expect(steps.nth(1)).toContainText("Checked and activated · to do");

    const application = main.getByRole("region", { name: "Application" });
    await expect(application.getByText(app.fullName, { exact: true })).toBeVisible();
    await expect(application.getByText(`${app.email} · email from the invite`)).toBeVisible();
    await expect(application.getByText(/^Attested “The information is true and I am the current barangay captain” on /)).toBeVisible();
    // Not a test place: no Test label.
    await expect(main.getByText("Test", { exact: true })).toHaveCount(0);

    const docs = application.getByRole("list", { name: "Documents" }).getByRole("listitem");
    await expect(docs).toHaveCount(3);
    await expect(docs.nth(0)).toContainText("Government ID");
    await expect(docs.nth(0)).toContainText("Required · JPG");
    await expect(docs.nth(1)).toContainText("Oath of office");
    await expect(docs.nth(1)).toContainText("Optional · not uploaded");
    await expect(docs.nth(1).getByRole("link")).toHaveCount(0);
    await expect(docs.nth(2)).toContainText("Certificate of proclamation");
    await expectFits(page);

    // Open goes to our own route, in a new tab; no Storage link anywhere on the page.
    const openId = docs.nth(0).getByRole("link", { name: /^Open Government ID/ });
    await expect(openId).toHaveAttribute("target", "_blank");
    const href = (await openId.getAttribute("href"))!;
    expect(href).toBe(`/en/admin/barangays/${app.barangayId}/documents/id`);
    expect(await page.content()).not.toMatch(/storage\/v1|supabase|token=/);

    // The file itself: the checked type, never cached, never sniffed, named by kind only.
    const file = await page.request.get(href);
    expect(file.status()).toBe(200);
    expect(file.headers()["content-type"]).toBe("image/jpeg");
    expect(file.headers()["cache-control"]).toBe("private, no-store");
    expect(file.headers()["x-content-type-options"]).toBe("nosniff");
    expect(file.headers()["content-disposition"]).toBe('inline; filename="id.jpg"');
    expect([...(await file.body())]).toEqual([...JPEG_BYTES]);

    // A click opens it in a new tab.
    const [tab] = await Promise.all([page.waitForEvent("popup"), openId.click()]);
    await expect(tab).toHaveURL(new URL(href, page.url()).href);
    await tab.close();

    // The proclamation was recorded as a PDF but its bytes are a PNG: never served; back
    // to the application with a warning.
    const proclamation = await page.request.get(`/en/admin/barangays/${app.barangayId}/documents/proclamation`, { maxRedirects: 0 });
    expect(proclamation.status()).toBe(307);
    expect(proclamation.headers()["content-type"] ?? "").not.toMatch(/image|pdf/);
    await page.goto(`/en/admin/barangays/${app.barangayId}/documents/proclamation`);
    await expect(page).toHaveURL(/\/en\/admin\/barangays\/[0-9a-f-]+\?file=proclamation&problem=mismatch$/);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "The Certificate of proclamation isn't the kind of file it was sent as, so it wasn't opened. Don't activate: ask the captain for a new file.",
    );

    // No file of that kind: back with "isn't there".
    await page.goto(`/en/admin/barangays/${app.barangayId}/documents/oath`);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("The Oath of office isn't there any more. Ask the captain to send it again.");
  });

  test("an unknown barangay is not found; a barangay with no application says what comes next", async ({ page }) => {
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin!);
    // The page streams (Cache Components): notFound() inside its Suspense boundary comes
    // after the 200 status, so the not-found page is checked by its words (docs/gotchas.md).
    for (const address of ["/en/admin/barangays/00000000-0000-4000-8000-00000000dead", "/en/admin/barangays/not-a-uuid"]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { name: "We can't find that page" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Steps" })).toHaveCount(0);
    }

    // The first barangay in the list with no invite.
    await page.goto("/en/admin/barangays?status=not_invited");
    const first = page.getByRole("main").getByRole("link").filter({ visible: true }).and(page.locator('a[href*="/admin/barangays/"]')).first();
    await first.click();
    await expect(page.getByText("No captain yet. Invite the captain by email after confirming the address by phone.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Application" })).toHaveCount(0);
    await page.getByRole("link", { name: "Invite a captain" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/invites$/);
  });
});

test("signed out, a document link sends to the admin login and serves no file", async ({ request }) => {
  const response = await request.get("/en/admin/barangays/00000000-0000-4000-8000-00000000dead/documents/id", { maxRedirects: 0 });
  expect([302, 307]).toContain(response.status());
  expect(response.headers()["location"]).toMatch(/\/en\/admin\/login/);
  expect(response.headers()["content-type"] ?? "").not.toMatch(/image|pdf/);
});
