import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { AxeBuilder } from "@axe-core/playwright";
import { start } from "./browser.mjs";

let world;
before(async () => (world = await start()));
after(() => world.stop());

describe("a shelf on its own", { timeout: 120_000 }, () => {
  it("opens each of the nine books on a quoted page", async () => {
    const page = await world.page();
    for (const { name, url } of world.sites.filter((site) => site.name !== "room")) {
      await page.goto(`${url}/`);
      await page.waitForSelector("#page i");
      assert.match(await page.locator("#page-title").textContent(), /^Page \d+$/, name);
      assert.ok((await page.locator("#text p.here").count()) === 1, name);
    }
    await page.context().close();
  });

  it("searches the book and turns to the page of a result", async () => {
    const page = await world.page();
    await page.goto("http://127.0.0.1:8609/");
    await page.waitForSelector("#page i");
    await page.fill("#words", "potato famine");
    await page.keyboard.press("Enter");
    await page.locator("#results button").first().click();
    await page.waitForFunction(() => document.querySelector("#page-title").textContent === "Page 490");
    assert.match(await page.locator("#text .here").textContent(), /potato/);
    await page.context().close();
  });

  it("opens the passage named in its address", async () => {
    const page = await world.page();
    await page.goto("http://127.0.0.1:8601/#en:263:3");
    await page.waitForFunction(() => document.querySelector("#page-title").textContent === "Page 237");
    await page.context().close();
  });

  it("answers its own visitor and turns the page", async () => {
    const page = await world.page();
    await page.goto("http://127.0.0.1:8601/");
    await page.waitForFunction(() => document.querySelector("#assistant-status")?.textContent.startsWith("Works without a key"));
    await page.fill("#ns-input", "Trafalgar Nelson");
    await page.click("#ns-send");
    await page.waitForFunction(() => /en:\d+:\d+ \| page/.test(document.querySelector("#ns-msgs").textContent));
    await page.context().close();
  });

  it("has no accessibility violations", async () => {
    const page = await world.page();
    await page.goto("http://127.0.0.1:8603/");
    await page.waitForSelector("#page i");
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3)}`),
      [],
    );
    await page.context().close();
  });

  it("runs without an error in the console", () => assert.deepEqual(world.problems, []));
});
