// TEMPORARY design-check spec (design-checker agent). Delete after use.
import { clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";
import * as OTPAuth from "otpauth";
import { writeFileSync } from "node:fs";
import { createTestAdmin, deleteTestAccount, type TestAccount } from "./helpers/accounts";

const OUT = "C:/Users/admdxblocal/AppData/Local/Temp/claude/s/800405689575/scratchpad/dc-140";
const ALL = [[360,780],[360,800],[375,667],[384,824],[393,852],[412,915],[430,932],[440,956],[768,1024],[1280,800],[1440,900]];
const FEW = [[360,800],[430,932],[1440,900]];
const SIZES: Record<string, number[][]> = { ceb: ALL, en: FEW, tl: FEW };

function totp(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret.replace(/\s/g, "")), digits: 6, period: 30, algorithm: "SHA1" }).generate();
}

const measures: Record<string, unknown> = {};

async function measure(page: Page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = window.innerWidth;
    const out: Record<string, unknown> = { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, vw };
    const clipped: string[] = [];
    const outside: string[] = [];
    const small: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden") continue;
      const label = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40)}"`;
      if (r.right > vw + 0.5 || r.left < -0.5) { if (!el.closest("svg") || el.tagName === "svg") outside.push(`${label} [${Math.round(r.left)}..${Math.round(r.right)}]`); }
      if ((cs.overflow !== "visible" || cs.textOverflow === "ellipsis") && el.scrollWidth > el.clientWidth + 1 && el.tagName !== "svg" && !el.closest("svg")) clipped.push(`${label} ${el.scrollWidth}>${el.clientWidth}`);
      if (el.matches("a, button, input, select, textarea, [role=button]") && (r.height < 44 || r.width < 44)) small.push(`${label} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    // Interactive elements: height
    out.buttons = Array.from(document.querySelectorAll("button, input, a")).map((b) => {
      const r = b.getBoundingClientRect();
      return `${b.tagName.toLowerCase()} "${(b.textContent || b.getAttribute("aria-label") || (b as HTMLInputElement).name || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.left)},${Math.round(r.top)}`;
    });
    // Text lines of h2 + button
    const h2 = document.querySelector("h2");
    out.h2 = h2 ? { text: h2.textContent, h: Math.round(h2.getBoundingClientRect().height), font: getComputedStyle(h2).fontSize + " " + getComputedStyle(h2).fontFamily.slice(0, 20) + " " + getComputedStyle(h2).fontWeight } : null;
    const card = document.querySelector("section[aria-labelledby]");
    out.card = card ? (() => { const r = card.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`; })() : null;
    out.pageHeight = de.scrollHeight;
    out.clipped = clipped; out.outside = outside; out.small = small;
    return out;
  });
}

async function shootAll(page: Page, lang: string, name: string) {
  for (const [w, h] of SIZES[lang]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const path = `${OUT}/${name}/${lang}-${w}x${h}.png`;
    await page.screenshot({ path, fullPage: true });
    measures[`${name}/${lang}-${w}x${h}`] = await measure(page);
  }
}

test.describe.configure({ timeout: 600_000 });
let admin: TestAccount | undefined;

test.beforeAll(async () => {
  await clerkSetup({ publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, secretKey: process.env.CLERK_SECRET_KEY, dotenv: false });
  admin = await createTestAdmin();
});
test.afterAll(async () => {
  await deleteTestAccount(admin);
  writeFileSync(`${OUT}/measures.json`, JSON.stringify(measures, null, 1));
});

test("design check: admin sign-in + totp", async ({ page }) => {
  await setupClerkTestingToken({ page });
  const a = admin!;
  // First sign-in (story 1.3), then sign out.
  await page.goto("/en/admin/login");
  await page.getByLabel("Work email").fill(a.email);
  await page.getByLabel("Password").fill(a.password);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/6-digit code sent to/).fill("424242");
  await page.getByRole("button", { name: "Confirm" }).click();
  const key = page.locator("code").first();
  await expect(key).toHaveText(/^[A-Z2-7 ]{16,}$/);
  const secret = (await key.textContent())!;
  await page.getByLabel("6-digit code from the app").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on 2-step login" }).click();
  await page.getByLabel("I’ve saved these backup codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);

  for (const lang of ["ceb", "en", "tl"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${lang}/admin/login`);
    await expect(page.locator("#sign-in-title")).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shootAll(page, lang, "signin");
    // Validation error on sign-in (empty submit) at 360 only
    await page.setViewportSize({ width: 360, height: 800 });
    await page.locator('form button[type="submit"]').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/signin-error/${lang}-360x800.png`, fullPage: true });
    measures[`signin-error/${lang}-360x800`] = await measure(page);

    await page.locator('input[name="email"]').fill(a.email);
    await page.locator('input[name="password"]').fill(a.password);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);
    await shootAll(page, lang, "totp");

    // Focus states (keyboard): code box, submit, back
    await page.setViewportSize({ width: 360, height: 800 });
    await page.locator('input[name="code"]').focus();
    await page.keyboard.press("Tab");
    await page.screenshot({ path: `${OUT}/totp-focus/${lang}-360x800-submit.png`, fullPage: true });
    await page.keyboard.press("Tab");
    await page.screenshot({ path: `${OUT}/totp-focus/${lang}-360x800-back.png`, fullPage: true });
    await page.locator('input[name="code"]').focus();
    await page.locator('input[name="code"]').press("ArrowRight");
    await page.screenshot({ path: `${OUT}/totp-focus/${lang}-360x800-input.png`, fullPage: true });

    // Wrong code
    await page.locator('input[name="code"]').fill("000000");
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('form [role="alert"]')).not.toBeEmpty({ timeout: 20_000 });
    await shootAll(page, lang, "totp-error");
    // Format error: 3 digits
    await page.setViewportSize({ width: 360, height: 800 });
    await page.locator('input[name="code"]').fill("123");
    await page.locator('form button[type="submit"]').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/totp-error/${lang}-360x800-format.png`, fullPage: true });
    // Back to the start for the next language
    await page.getByRole("button", { name: /^(Back|Bumalik|Balik)$/ }).click();
    await expect(page.locator('input[name="email"]')).toBeVisible();
  }
});
