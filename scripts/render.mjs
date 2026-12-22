// Render the pages in docs/ that become images: the share card and the diagram.
//
//   node scripts/render.mjs

import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { executable } from "../tests/e2e/browser.mjs";

/** @type {[string, string, number, number, number][]} */
const JOBS = [
  ["docs/og.html", "room/og.png", 1200, 630, 1],
  ["docs/architecture.html", "docs/architecture.png", 1200, 860, 2],
];

const browser = await chromium.launch({ executablePath: executable() });
await Promise.all(
  JOBS.map(async ([source, target, width, height, deviceScaleFactor]) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await page.goto(new URL(`../${source}`, import.meta.url).href);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: fileURLToPath(new URL(`../${target}`, import.meta.url)) });
    console.log(target);
  }),
);
await browser.close();
