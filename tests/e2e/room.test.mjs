import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { AxeBuilder } from "@axe-core/playwright";
import { start } from "./browser.mjs";

let world;
before(async () => (world = await start()));
after(() => world.stop());

const ROOM = "http://localhost:8600/";
const settled = (page) =>
  page.waitForFunction(() => document.querySelector("#assistant-status")?.textContent.startsWith("Works without a key"));
const idle = (page) =>
  page.waitForFunction(
    () => !document.querySelector("#shelf").classList.contains("busy") && document.querySelectorAll("#ns-msgs .ns-msg.bot").length > 1,
    null,
    { timeout: 25_000 },
  );
const axe = async (page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3)}`,
  );

describe("the reading room", { timeout: 120_000 }, () => {
  it("opens on Waterloo with three scans, three highlights and no contact with another site", async () => {
    const page = await world.page();
    const others = [];
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== new URL(ROOM).origin) others.push(request.url());
    });
    await page.goto(ROOM);
    await settled(page);
    assert.equal(await page.locator("main h2").first().textContent(), "Who won at Waterloo?");
    assert.equal(await page.locator(".books .scan").count(), 3);
    assert.ok((await page.locator(".books .scan i").count()) >= 3);
    assert.deepEqual(others, []);
    await page.context().close();
  });

  it("shows every prepared event with a scan or a stated silence for each book", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await page.waitForSelector("#events button");
    const ids = await page.locator("#events button").evaluateAll((buttons) => buttons.map((button) => button.dataset.event));
    assert.equal(ids.length, 10);
    for (const id of ids) {
      await page.click(`[data-event="${id}"]`);
      const books = await page.locator(".book-body").count();
      assert.ok(books >= 2, id);
      assert.equal(await page.locator(".book-body .scan img").count(), books, id);
      const loaded = await page
        .locator(".book-body .scan img")
        .evaluateAll((images) =>
          Promise.all(images.map((image) => ((image.loading = "eager"), image.decode().then(() => image.naturalWidth > 0)))),
        );
      assert.ok(loaded.every(Boolean), id);
    }
    await page.context().close();
  });

  it("asks four other sites after the visitor agrees, and lays the answer on the desk", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    await page.fill("#ask-input", "What do the books say about the War of 1812?");
    await page.keyboard.press("Enter");
    await page.locator(".slip button.all").first().click();
    await idle(page);
    assert.equal(await page.locator("main h2").first().textContent(), "Who won the War of 1812?");
    assert.deepEqual(await page.locator("#shelf li[data-state=out]").evaluateAll((list) => list.map((li) => li.id).sort()), [
      "spine-ca",
      "spine-en",
      "spine-qc",
      "spine-us",
    ]);
    await page.context().close();
  });

  it("shows the whole consent slip, down to its last button, in a small window", async () => {
    const page = await world.page({ viewport: { width: 1200, height: 700 }, reducedMotion: "reduce" });
    await page.goto(ROOM);
    await settled(page);
    await page.click("#open-assistant");
    const hidden = await page.evaluate(async () => {
      for (const details of document.querySelectorAll("#agent-app details[open]")) details.open = false;
      const { room } = await import("./room.js");
      const requestText = "Napoleon Bonaparte: how does this book judge him, hero or tyrant? Character, deeds, tone.";
      room.assistant.consent({ peerOrigin: room.books[1].url, requestText });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const log = document.querySelector("#ns-msgs").getBoundingClientRect();
      return document.querySelector(".slip button.no").getBoundingClientRect().bottom - log.bottom;
    });
    assert.ok(hidden < 1, `${hidden} px of the last button are out of view`);
    await page.context().close();
  });

  it("contacts no other site when the visitor says no", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    const others = [];
    page.on("request", (request) => {
      if (request.url().includes("127.0.0.1")) others.push(request.url());
    });
    await page.fill("#ask-input", "Waterloo");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 3; i += 1) await page.locator(".slip:not(.answered) button.no").first().click();
    await idle(page);
    assert.deepEqual(others, []);
    assert.equal(await page.locator("#shelf li[data-state=declined]").count(), 3);
    await page.context().close();
  });

  it("finds a question nobody prepared by its words, and shows the pages of the shelves", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    await page.fill("#ask-input", "Columbus voyage 1492");
    await page.keyboard.press("Enter");
    await page.locator(".slip button.all").first().click();
    await idle(page);
    assert.match(await page.locator("main .when").textContent(), /Asked of the books/);
    assert.ok((await page.locator(".book-body .passage").count()) >= 2);
    await page.context().close();
  });

  it("runs an example question on three shelves without a key", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    await page.click("#examples button >> nth=0");
    await page.locator(".slip button.all").first().click();
    await idle(page);
    assert.equal(await page.locator("main h2").first().textContent(), "Was Napoleon a hero or a tyrant?");
    assert.equal(await page.locator(".book").count(), 3);
    assert.match(await page.locator("main").textContent(), /deposed dynasties at will/);
    await page.context().close();
  });

  it("shows the agents' progress in plain words", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    await page.evaluate(() => {
      window.said = new Set();
      new MutationObserver(() =>
        document.querySelectorAll(".ns-turn-status-text").forEach((line) => window.said.add(line.textContent)),
      ).observe(document.querySelector("#ns-msgs"), { childList: true, subtree: true, characterData: true });
    });
    await page.click("#examples button:nth-of-type(1)");
    await page.click(".slip button.all");
    await idle(page);
    const said = await page.evaluate(() => [...window.said]);
    assert.ok(said.length > 2);
    assert.deepEqual(
      said.filter((line) => /Website|finished;/.test(line)),
      [],
    );
  });

  it("refuses an altered quotation through the action the agents call", async () => {
    const page = await world.page();
    await page.goto(ROOM);
    await settled(page);
    const receipts = await page.evaluate(async () => {
      const { engine } = window.__nsweb;
      const scope = { base: engine.top.base, network: engine.top.network.name };
      const entry = engine.actions.catalog(scope).find((action) => action.name === "write_comparison");
      const write = (quote) =>
        engine.actions.execute(
          engine.actions.prepare({
            kind: "action",
            action: entry.ref,
            arguments: { rows: [{ ask: "Who was winning?", cells: [{ ref: "fr:163:7", quote, says: "The French." }] }] },
          }),
          async () => true,
          crypto.randomUUID(),
        );
      const { room } = await import("./room.js");
      const ref = room.desk.view.passages.find((passage) => passage.key === "fr-1").ref;
      const run = async (quote) => (await write(quote).catch(() => null)) ?? null;
      return {
        ref,
        altered: await run("Les Anglais allaient être vainqueurs; mais voici"),
        exact: room.desk.compare([
          { ask: "Who was winning?", cells: [{ ref, quote: "Les Anglais allaient être battus", says: "The French." }] },
        ]),
      };
    });
    assert.match(JSON.stringify(receipts.altered), /not on the (page|desk)/);
    assert.equal(receipts.exact.ok, true);
    await page.context().close();
  });

  it("fills a class sheet that survives until the visitor confirms emptying it", async () => {
    const page = await world.page();
    await page.goto(`${ROOM}#mexico-1846`);
    await page.click("text=Make the class sheet");
    assert.equal(await page.locator("#sheet .extract").count(), 2);
    assert.equal(await page.locator("#sheet .a4 li").count(), 3);
    await page.click("text=Empty the sheet");
    await page.locator(".confirm button:not(.yes)").click();
    assert.equal(await page.locator("#sheet .extract").count(), 2);
    await page.click(".sheet-tools >> text=Empty the sheet");
    await page.locator(".confirm button.yes").click();
    await page.waitForSelector("#sheet", { state: "hidden" });
    assert.equal(await page.locator("#sheet-count").isVisible(), false);
    await page.context().close();
  });

  it("says on the status line when a request for the sheet leaves it as it was", async () => {
    const page = await world.page();
    await page.goto(`${ROOM}#joan-of-arc`);
    await settled(page);
    await page.click("text=Make the class sheet");
    const before = await page.locator("#sheet .a4").innerText();
    await page.click(".sheet-tools >> text=Rewrite for an age or a language");
    assert.match(await page.inputValue("#ns-input"), /class sheet/);
    await page.click("#agent-app #ns-send");
    await page.waitForFunction(() => /has not changed/.test(document.querySelector("#assistant-status")?.textContent ?? ""));
    assert.match(await page.locator("#ns-msgs .ns-msg.bot").last().innerText(), /own AI key/);
    await page.click("#open-sheet");
    assert.equal(await page.locator("#sheet .a4").innerText(), before);
    await page.context().close();
  });

  it("asks for the sheet in a conversation of its own, and keeps the earlier one", async () => {
    const page = await world.page();
    const spanish = "Rewrite the class sheet for 12-year-olds, in Spanish.";
    const sent = [];
    page.on("request", (request) => {
      if (!request.url().endsWith("/chat/completions")) return;
      const { messages } = request.postDataJSON();
      if (/front desk/.test(messages[0].content))
        sent.push(messages.filter((message) => message.role === "user").map((message) => message.content));
    });
    await page.goto(ROOM);
    await settled(page);
    await page.click("#open-assistant");
    for (const text of ["Hello", spanish, "Now in German.", "Hello"]) {
      const answers = await page.locator("#ns-msgs .ns-msg.bot").count();
      await page.fill("#ns-input", text);
      await page.click("#agent-app #ns-send");
      await page.waitForFunction(
        (count) => document.querySelectorAll("#ns-msgs .ns-msg.bot").length > count && !document.querySelector("#ns-send.ns-send-steering"),
        answers,
      );
    }
    assert.deepEqual(sent.at(1), [spanish]);
    assert.deepEqual(sent.at(2), [spanish, "Now in German."]);
    assert.deepEqual(sent.at(-1), ["Hello", spanish, "Now in German.", "Hello"]);
    await page.context().close();
  });

  it("keeps the model settings open for a visitor who opened them while the agents were loading", async () => {
    const page = await world.page();
    await page.goto(ROOM, { waitUntil: "commit" });
    await page.waitForFunction(() => document.querySelector("#shelf li"));
    await page.click("#open-assistant");
    await settled(page);
    assert.equal(await page.locator("#ns-key").isVisible(), true);
    await page.context().close();
  });

  it("prints the class sheet, and only the sheet, on one page", async () => {
    const page = await world.page();
    await page.goto(`${ROOM}#famine-1845`);
    await page.click("text=Make the class sheet");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".print-copy .name-line").isVisible(), true);
    assert.equal(await page.locator(".paper").isVisible(), false);
    const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
    assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, 1);
    await page.context().close();
  });

  it("works on a phone without sideways scrolling", async () => {
    const page = await world.page({ viewport: { width: 390, height: 844 } });
    await page.goto(`${ROOM}#war-of-1812`);
    await page.waitForSelector(".books");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.context().close();
  });

  it("has no accessibility violations, with the drawer closed and open", async () => {
    const page = await world.page({ reducedMotion: "reduce" });
    await page.goto(ROOM);
    await settled(page);
    assert.deepEqual(await axe(page), []);
    await page.click("#open-assistant");
    assert.deepEqual(await axe(page), []);
    await page.context().close();
  });

  it("runs without an error in the console", () => assert.deepEqual(world.problems, []));
});
