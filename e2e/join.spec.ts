import { expect, test, type Page } from "@playwright/test";
import { deleteSeededInvite, seedInvite, testIp, type SeededInvite } from "./helpers/invites";

// Slice 2.2.0 (story 2.2, #45): the captain join's first step, the invite code.
// Each test is its own visitor (x-real-ip, which Vercel sets in production), so the
// 10-tries-per-IP limit of one test never touches another.

test.describe.configure({ timeout: 60_000 });

const invites: SeededInvite[] = [];
test.afterEach(async () => {
  await Promise.all(invites.splice(0).map(deleteSeededInvite));
});

async function seed(opts?: Parameters<typeof seedInvite>[0]) {
  const invite = await seedInvite(opts);
  invites.push(invite);
  return invite;
}

async function asNewVisitor(page: Page) {
  await page.setExtraHTTPHeaders({ "x-real-ip": testIp() });
}

const codeBox = (page: Page) => page.getByRole("textbox", { name: "Invite code" });
const checkButton = (page: Page) => page.getByRole("button", { name: "Check invite" });
/** The card's error line (Next's route announcer is an empty alert too). */
const errorLine = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

async function tryCode(page: Page, code: string) {
  await codeBox(page).fill(code);
  await checkButton(page).click();
}

test("the link from the email checks its code and shows the invite; the code leaves the address bar", async ({ page }) => {
  const invite = await seed();
  await asNewVisitor(page);
  await page.goto(`/en/join#code=${invite.code}`);

  await expect(page.getByRole("heading", { name: "Your invite." })).toBeFocused();
  await expect(page.getByText(invite.fullName)).toBeVisible();
  await expect(page.getByText(`Punong barangay · ${invite.barangay}, ${invite.city}`)).toBeVisible();
  await expect(page.getByText(/^The code works until \w{3} \d{1,2}, \d{4}\.$/)).toBeVisible();
  expect(page.url()).toMatch(/\/en\/join$/);
  // Step 1 of 6 on the canvas's step list (the list shows from tablet width up).
  await expect(page.getByText("Step 1 of 6")).toBeVisible();

  // Nothing about the code is left on the page.
  expect(await page.content()).not.toContain(invite.code);

  // Fits: no sideways scrolling on any size.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a typed code with spaces, hyphens and small letters works; Use a different code goes back", async ({ page }) => {
  const invite = await seed({ status: "not_sent" });
  await asNewVisitor(page);
  await page.goto("/en/join");
  await expect(page.getByRole("heading", { name: "Enter your invite code." })).toBeVisible();

  const typed = `${invite.code.slice(0, 5).toLowerCase()}-${invite.code.slice(5)} `;
  await tryCode(page, typed);
  await expect(page.getByText(invite.fullName)).toBeVisible();

  await page.getByRole("button", { name: "Use a different code" }).click();
  await expect(codeBox(page)).toBeFocused();
  await expect(codeBox(page)).toHaveValue("");
});

test("wrong, partial, used, expired and revoked codes each get their message", async ({ page }) => {
  const used = await seed({ status: "used" });
  const expired = await seed({ status: "expired", expiresInHours: -24 });
  const pastDate = await seed({ status: "sent", expiresInHours: -1 });
  const revoked = await seed({ status: "revoked" });
  const open = await seed();
  await asNewVisitor(page);
  await page.goto("/en/join");

  const error = errorLine(page);
  const expectError = async (code: string, message: string) => {
    await tryCode(page, code);
    await expect(error).toHaveText(message);
    await expect(codeBox(page)).toHaveAttribute("aria-invalid", "true");
  };

  const wrong = "That code is wrong. Check it in the email from SkillsPinas.";
  await expectError(open.code.slice(0, 9), wrong);
  await expectError(open.code.slice(0, 9) + (open.code[9] === "A" ? "B" : "A"), wrong);
  await expectError("", wrong);
  await expectError(used.code, "This invite has already been used. If that wasn't you, contact SkillsPinas.");
  await expectError(expired.code, "This invite has expired. Ask the SkillsPinas admin to send a new code.");
  await expectError(pastDate.code, "This invite has expired. Ask the SkillsPinas admin to send a new code.");
  await expectError(revoked.code, "This invite was cancelled. Ask the SkillsPinas admin if you think that's a mistake.");
  // None of them shows whose invite it was.
  for (const invite of [used, expired, pastDate, revoked]) await expect(page.getByText(invite.fullName)).toHaveCount(0);

  // Typing again clears the message.
  await codeBox(page).fill("A");
  await expect(error).toHaveCount(0);
});

test("10 tries per hour from one IP: the 10th is checked, the 11th refused", async ({ page }) => {
  const invite = await seed();
  await asNewVisitor(page);
  await page.goto("/en/join");

  const wrong = page.getByRole("alert").filter({ hasText: "That code is wrong." });
  const other = invite.code.slice(0, 9) + (invite.code[9] === "A" ? "B" : "A");
  for (let i = 1; i <= 9; i++) {
    await tryCode(page, other);
    await expect(wrong).toBeVisible();
    await codeBox(page).fill("");
  }
  await tryCode(page, invite.code);
  await expect(page.getByText(invite.fullName)).toBeVisible();

  await page.getByRole("button", { name: "Use a different code" }).click();
  await tryCode(page, invite.code);
  await expect(errorLine(page)).toHaveText("Too many tries. Wait an hour, then try again.");
  await expect(page.getByText(invite.fullName)).toHaveCount(0);

  // Another visitor still has their own 10.
  await asNewVisitor(page);
  await tryCode(page, invite.code);
  await expect(page.getByText(invite.fullName)).toBeVisible();
});

test("in Tagalog, by keyboard only", async ({ page }) => {
  const invite = await seed();
  await asNewVisitor(page);
  await page.goto("/tl/join");
  await expect(page.getByRole("heading", { name: "Ilagay ang invite code mo." })).toBeVisible();

  // Tab from the top of the page to the box: the header's links come first.
  for (let i = 0; i < 10 && !(await codeBox(page).evaluate((el) => el === document.activeElement).catch(() => false)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeFocused();
  await page.keyboard.type("ZZZZZZZZZZ");
  await page.keyboard.press("Enter");
  await expect(errorLine(page)).toHaveText("Mali ang code na iyan. Tingnan ito sa email mula sa SkillsPinas.");

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(invite.code);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ang imbitasyon mo." })).toBeFocused();
  await expect(page.getByText(`Punong barangay · ${invite.barangay}, ${invite.city}`)).toBeVisible();
});
