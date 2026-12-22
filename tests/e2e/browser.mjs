// Starts the ten built sites and a silent browser for the end-to-end tests.

import { existsSync, globSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { serveAll } from "../../scripts/serve.mjs";

/** A browser already on this computer, or Playwright's own. */
export function executable() {
  const wanted = process.env.CHROME;
  if (wanted) return wanted;
  const folder = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!folder || existsSync(chromium.executablePath())) return undefined;
  return globSync(`${folder}/chromium_headless_shell-*/**/chrome-headless-shell{,.exe}`)[0];
}

export async function start() {
  // run.mjs serves the sites once for every suite. A suite started alone serves them itself.
  const served = process.env.SITES_SERVED === "1";
  const { sites, close } = served
    ? { sites: JSON.parse(await readFile(new URL("../../dist/sites.json", import.meta.url), "utf8")), close: async () => {} }
    : await serveAll("dist");
  const browser = await chromium.launch({ executablePath: executable(), args: ["--mute-audio"] });
  const problems = [];
  return {
    sites,
    problems,
    async page(options = {}) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(`console: ${message.text()}`);
      });
      return page;
    },
    async stop() {
      await browser.close();
      await close();
    },
  };
}
