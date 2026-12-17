// usage: node shot.mjs <in.html (from dcpreview.js)> <out.png> <width> <minHeight>
// Full-page screenshot with the repo's Playwright, using the installed Edge.
import { createRequire } from 'module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const [inp, out, w, minH] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: +w, height: +minH } });
await page.goto('file:///' + inp.replace(/\\/g, '/'));
await page.waitForTimeout(1500);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
