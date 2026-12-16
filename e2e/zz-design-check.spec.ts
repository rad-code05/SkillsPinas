// TEMPORARY (design-checker): screenshots + measurements for slice 1.6.0. Delete after use.
import { writeFileSync } from "node:fs";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { createClient } from "@supabase/supabase-js";
import { test, type Page } from "@playwright/test";
import { createTestAdmin, deleteTestAccount, localStack, type TestAccount } from "./helpers/accounts";
import { completeFirstSignIn } from "./helpers/admin-sign-in";

const ALL_SIZES: [number, number][] = [
  [360, 780], [360, 800], [375, 667], [384, 824], [393, 852], [412, 915], [430, 932], [440, 956], [768, 1024], [1280, 800], [1440, 900],
];
const ONLY = process.env.DC_SIZES ? process.env.DC_SIZES.split(",").map(Number) : null;
const SIZES = ALL_SIZES.filter(([w]) => !ONLY || ONLY.includes(w));
const LANGS = ["en", "tl", "ceb"];
const SCREENS: [string, string][] = [
  ["admin-home", "/admin"],
  ["barangays", "/admin/barangays"],
  ["barangays-p2", "/admin/barangays?page=2"],
  ["barangays-p7", "/admin/barangays?page=7"],
];
const OUT = process.env.DC_OUT ?? "test-results/design-check";

async function measure(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const r = (e: Element) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const name = (e: Element) => (e.getAttribute("aria-label") || (e as HTMLElement).innerText || e.tagName).trim().slice(0, 40);
    const visible = (e: Element) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const out: Record<string, unknown> = {
      scrollWidth: document.documentElement.scrollWidth, clientWidth: vw,
      bodyScrollWidth: document.body.scrollWidth,
    };
    const offscreen: string[] = [];
    document.querySelectorAll("body *").forEach((e) => { if (!visible(e)) return; const b = e.getBoundingClientRect(); if (b.right > vw + 0.5 || b.left < -0.5) { if (!e.closest(".sr-only") && !e.closest("[class*=overflow-x-auto]")) offscreen.push(`${e.tagName}.${(e.className as string).toString().slice(0, 30)} ${Math.round(b.left)}-${Math.round(b.right)}`); } });
    out.offscreen = offscreen.slice(0, 10);
    const clipped: string[] = [];
    document.querySelectorAll("main *, header *").forEach((e) => { const h = e as HTMLElement; if (!visible(e) || h.closest(".sr-only")) return; if (h.scrollWidth > h.clientWidth + 1 && getComputedStyle(h).overflowX !== "visible") clipped.push(`${e.tagName} ${name(e)} ${h.scrollWidth}>${h.clientWidth}`); });
    out.clipped = clipped.slice(0, 10);
    const small: string[] = [];
    document.querySelectorAll("a, button, [role=button]").forEach((e) => { if (!visible(e)) return; const b = e.getBoundingClientRect(); if (b.width < 44 || b.height < 44) small.push(`${name(e)} ${Math.round(b.width)}x${Math.round(b.height)}`); });
    out.smallTargets = small;
    const header = document.querySelector("header");
    if (header) {
      out.header = r(header);
      out.headerItems = Array.from(header.querySelectorAll(":scope > div > *")).map((e) => ({ t: name(e), ...r(e) }));
      out.langLinks = Array.from(header.querySelectorAll("nav[aria-label] a[hreflang]")).map((e) => ({ t: name(e), ...r(e) }));
    }
    const h1 = document.querySelector("h1"); if (h1) { const s = getComputedStyle(h1); out.h1 = { ...r(h1), font: s.fontFamily.slice(0, 30), size: s.fontSize, weight: s.fontWeight, lh: s.lineHeight }; }
    const pager = document.querySelector('nav[aria-label]:not(header nav)');
    const pagers = Array.from(document.querySelectorAll("main nav")).map((n) => ({ ...r(n), items: Array.from(n.querySelectorAll("a, span[aria-disabled], span")).filter(visible).map((e) => ({ t: name(e), ...r(e) })) }));
    out.pager = pagers; void pager;
    const table = document.querySelector("table"); out.tableVisible = !!table && visible(table);
    if (table && visible(table)) out.ths = Array.from(table.querySelectorAll("thead th")).map((e) => ({ t: name(e), ...r(e) }));
    const ul = document.querySelector("main ul"); out.cardsVisible = !!ul && visible(ul);
    const imgs = Array.from(document.querySelectorAll("img")).map((i) => ({ src: i.getAttribute("src"), alt: i.getAttribute("alt"), w: i.width, h: i.height, nw: i.naturalWidth, nh: i.naturalHeight }));
    out.imgs = imgs;
    const svgs = Array.from(document.querySelectorAll("svg")).filter(visible).map((s) => ({ aria: s.getAttribute("aria-hidden"), ...r(s) }));
    out.svgs = svgs;
    // overlapping header children
    const kids = header ? Array.from(header.querySelectorAll(":scope > div > *")) : [];
    const overlaps: string[] = [];
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect(); if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(`${name(kids[i])} x ${name(kids[j])}`); }
    out.headerOverlaps = overlaps;
    return out;
  });
}

test("design check 1.6.0", async ({ page, browser }) => {
  test.setTimeout(30 * 60_000);
  let admin: TestAccount | undefined;
  const results: Record<string, unknown> = {};
  try {
    admin = await createTestAdmin();
    await setupClerkTestingToken({ page });
    await completeFirstSignIn(page, admin);
    const state = await page.context().storageState();

    for (const [w, h] of SIZES) {
      const phone = w <= 480;
      const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
      ctx.setDefaultTimeout(20_000); const p = await ctx.newPage();
      await setupClerkTestingToken({ page: p });
      for (const lang of LANGS) {
        for (const [screen, path] of SCREENS) {
          if (screen !== "admin-home" && screen !== "barangays" && !(w === 360 || w === 430 || w === 768 || w === 1440)) continue;
          await p.goto(`/${lang}${path}`);
          await p.waitForLoadState("networkidle");
          await p.evaluate(() => document.fonts.ready);
          const file = `${OUT}/${screen}/${lang}-${w}x${h}.png`;
          await p.screenshot({ path: file, fullPage: true });
          results[`${screen}/${lang}-${w}x${h}`] = { url: p.url(), ...(await measure(p)) };
        }
      }
      await ctx.close();
    }

    // States at 360 and 1440: focus/hover, long name.
    for (const [w, h] of [[360, 800], [1440, 900]] as [number, number][]) {
      const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, isMobile: w < 480, deviceScaleFactor: w < 480 ? 2 : 1 });
      ctx.setDefaultTimeout(20_000); const p = await ctx.newPage();
      await setupClerkTestingToken({ page: p });
      await p.goto("/en/admin/barangays?page=2");
      await p.waitForLoadState("networkidle");
      await p.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Next" }).focus();
      await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
      await p.getByRole("navigation", { name: "Pages" }).scrollIntoViewIfNeeded();
      await p.screenshot({ path: `${OUT}/states/pager-focus-${w}.png` });
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.getByRole("button", { name: "Sign out" }).hover();
      await p.screenshot({ path: `${OUT}/states/signout-hover-${w}.png`, clip: { x: 0, y: 0, width: w, height: 200 } });
      await p.getByRole("button", { name: "Sign out" }).focus();
      await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
      await p.screenshot({ path: `${OUT}/states/signout-focus-${w}.png`, clip: { x: 0, y: 0, width: w, height: 200 } });
      await p.goto("/en/admin");
      await p.waitForLoadState("networkidle");
      await p.getByRole("link", { name: /Open the list/ }).hover();
      await p.screenshot({ path: `${OUT}/states/home-card-hover-${w}.png`, fullPage: true });
      await p.getByRole("link", { name: /Open the list/ }).focus();
      await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
      await p.screenshot({ path: `${OUT}/states/home-card-focus-${w}.png`, fullPage: true });
      await ctx.close();
    }

    // Long name
    const { url, secretKey } = localStack();
    const db = createClient(url, secretKey, { auth: { persistSession: false } });
    await db.from("users").update({ display_name: "Maria Concepcion Dela Cruz-Villanueva y Santiago-Montemayor" }).eq("id", admin.userId);
    for (const lang of LANGS) {
      const ctx = await browser.newContext({ storageState: state, viewport: { width: 360, height: 800 }, isMobile: true, deviceScaleFactor: 2 });
      ctx.setDefaultTimeout(20_000); const p = await ctx.newPage();
      await setupClerkTestingToken({ page: p });
      await p.goto(`/${lang}/admin`);
      await p.waitForLoadState("networkidle");
      await p.screenshot({ path: `${OUT}/states/long-name-${lang}-360.png`, fullPage: true });
      results[`long-name/${lang}`] = await measure(p);
      await ctx.close();
    }
  } finally {
    writeFileSync(`${OUT}/metrics.json`, JSON.stringify(results, null, 1));
    await deleteTestAccount(admin);
  }
});
