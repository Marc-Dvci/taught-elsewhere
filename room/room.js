// The reading room's page: it renders the desk and gives the agents and the buttons the same
// methods.

import { Desk } from "./core/desk.mjs";
import { belonging, locate, strips as stripsOf } from "./core/quote.mjs";
import { asksForSheet, changesSheet, clip, excerpt, mergeQuotes, sheetHistory, typeset } from "./core/text.mjs";
import { el, scanCrop } from "./dom.js";
import { openSheet, refreshSheet } from "./sheet.js";

const $ = (selector) => document.querySelector(selector);
const FIRST_EVENT = "waterloo";

class Room {
  constructor() {
    this.assistant = null;
    /** How many times an agent has written the class sheet in this visit. */
    this.sheetWrites = 0;
    /** That count when the latest message was sent. */
    this.sheetWritesBefore = 0;
    /** The visitor's latest messages in a row about the sheet. */
    this.sheetRequests = [];
    /** The status line to put back once a note about the sheet has been read. */
    this.statusText = null;
    /** Pages fetched from the shelves in this visit, by "book:leaf". */
    this.pages = new Map();
    this.ready = this.load();
  }

  async load() {
    const library = await (await fetch(new URL("data/library.json", document.baseURI))).json();
    this.library = library;
    this.desk = new Desk(library, () => this.render());
    this.books = library.books;
    this.bookOf = new Map(library.books.map((book) => [book.id, book]));
    this.drawShelf();
    this.drawEvents();
    this.drawExamples();
    $("#totals").textContent =
      `Nine schoolbooks, ${library.totals.pages.toLocaleString("en")} pages, ${library.totals.words.toLocaleString("en")} words, 1889 to 1922.`;
    this.listen();
    const wanted = location.hash.slice(1);
    this.openEvent(this.desk.events.has(wanted) ? wanted : FIRST_EVENT, { quiet: true });
    return { books: library.books, events: library.events };
  }

  listen() {
    $("#ask").addEventListener("submit", (event) => {
      event.preventDefault();
      const input = $("#ask-input");
      const question = input.value.trim();
      if (!question) return input.focus();
      this.ask(question);
      input.value = "";
    });
    $("#open-assistant").addEventListener("click", () => this.openDrawer(true));
    $("#close-drawer").addEventListener("click", () => this.closeDrawer());
    $("#open-sheet").addEventListener("click", () => this.showSheet());
    window.addEventListener("hashchange", () => {
      const id = location.hash.slice(1);
      if (this.desk.events.has(id) && this.desk.view?.id !== id) this.openEvent(id);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("#drawer").hidden && !document.querySelector("dialog[open]")) this.closeDrawer();
    });
  }

  /** @param {string} question */
  async ask(question) {
    this.openDrawer(false);
    if (!this.assistant?.engine) await this.whenConnected();
    this.assistant?.ask(question);
  }

  whenConnected() {
    this.connection ??= new Promise((resolve) => (this.connected = resolve));
    return this.connection;
  }

  connected() {}

  /** @param {boolean} settings open the model settings as well */
  openDrawer(settings) {
    $("#drawer").hidden = false;
    document.body.classList.add("asking");
    $("#open-assistant").setAttribute("aria-expanded", "true");
    const panel = document.querySelector("#agent-app .ns-settings");
    if (settings) this.settingsWanted = true;
    if (panel && settings) panel.open = true;
  }

  closeDrawer() {
    $("#drawer").hidden = true;
    document.body.classList.remove("asking");
    $("#open-assistant").setAttribute("aria-expanded", "false");
    $("#open-assistant").focus();
  }

  /**
   * @param {string} id
   * @param {{quiet?: boolean}} [options]
   */
  openEvent(id, { quiet = false } = {}) {
    const result = this.desk.open(id);
    if (result.ok && !quiet && location.hash.slice(1) !== id) history.replaceState(null, "", `#${id}`);
    return result;
  }

  /**
   * Fetch the passages from the shelves that found them and lay them on the desk.
   *
   * @param {{question: string, passages: {ref: string, translation?: string}[]}} args
   */
  async layPassages({ question, passages }) {
    const laid = [];
    const problems = [];
    for (const { ref, translation } of passages) {
      const [id, leaf] = ref.split(":");
      const book = this.bookOf.get(id);
      if (!book || !/^[a-z]+:\d+:\d+$/.test(ref)) {
        problems.push({ ref, reason: "This is not a ref from a shelf. A ref looks like fr:163:4." });
        continue;
      }
      if (!this.assistant?.allowed.has(new URL(book.url).host)) {
        problems.push({ ref, reason: `The visitor has not agreed to contact ${book.country}'s shelf. Ask that shelf first.` });
        continue;
      }
      const page = await this.fetchPage(book, Number(leaf)).catch(() => null);
      const passage = page?.passages.find((entry) => entry.ref === ref);
      if (!passage) {
        problems.push({ ref, reason: "That shelf has no passage with this ref." });
        continue;
      }
      laid.push({
        ref,
        book: id,
        leaf: page.leaf,
        page: page.page,
        text: passage.text,
        translation: book.language === "en" ? "" : (translation ?? ""),
        strips: passage.strips,
      });
    }
    if (!laid.length) return { ok: false, reason: "No passage could be laid on the desk.", problems };
    const result = this.desk.lay(question, laid);
    return problems.length ? { ...result, problems } : result;
  }

  /**
   * @param {any} book
   * @param {number} leaf
   */
  async fetchPage(book, leaf) {
    const key = `${book.id}:${leaf}`;
    if (!this.pages.has(key)) {
      const reply = await fetch(`${book.url}/text/pages/${leaf}.json`, { credentials: "omit" });
      if (!reply.ok) throw new Error(`${book.site} answered ${reply.status}`);
      this.pages.set(key, await reply.json());
    }
    return this.pages.get(key);
  }

  /** @param {any} words */
  writeSheet(words) {
    const result = this.desk.writeSheet(words);
    if (result.ok) {
      this.sheetWrites += 1;
      this.showSheet();
    }
    return result;
  }

  /**
   * The messages that go to the front desk with a request about the class sheet: the requests
   * about the sheet just before it. The sheet writer reads the desk itself, and after a few
   * answers in words a front desk tends to describe a sheet instead of calling the writer.
   *
   * @param {string} asked
   * @returns {string[] | null} null when the message is about something else
   */
  sheetConversation(asked) {
    const earlier = this.sheetRequests;
    if (!asksForSheet(asked) && !(earlier.length && changesSheet(asked))) return null;
    this.sheetRequests = [...earlier, asked].slice(-4);
    return sheetHistory(earlier, this.sheetWrites !== this.sheetWritesBefore);
  }

  /**
   * When a message about the class sheet ends without a new sheet, the status line says so,
   * whatever the answer claims. A message that follows one about the sheet counts when its
   * answer speaks of the sheet.
   *
   * @param {boolean} running @param {string} asked @param {string} answer
   */
  followSheet(running, asked, answer) {
    const status = $("#assistant-status");
    if (running) {
      if (this.statusText !== null) status.textContent = this.statusText;
      this.statusText = null;
      this.sheetWritesBefore = this.sheetWrites;
      return;
    }
    const about = this.sheetRequests.at(-1) === asked || (this.sheetRequests.length > 0 && asksForSheet(answer));
    if (!about) this.sheetRequests = [];
    if (!about || this.sheetWrites !== this.sheetWritesBefore) return;
    this.statusText = status.textContent;
    status.textContent = "The class sheet has not changed. Open it and choose Rewrite for an age or a language to ask again.";
  }

  showSheet() {
    if (!this.desk.sheet.extracts.length) this.desk.startSheet();
    openSheet(this);
  }

  /* ---------- drawing ---------- */

  drawShelf() {
    const longest = Math.max(...this.books.map((book) => book.pageCount));
    $("#shelf").replaceChildren(
      ...this.books.map((book) =>
        el(
          "li",
          { id: `spine-${book.id}` },
          el(
            "a",
            {
              href: `${book.url}/`,
              target: "_blank",
              rel: "noopener",
              "data-year": book.year,
              class: book.country.length > 9 ? "long" : "",
              title: `${book.title}, ${book.year}. Open this shelf's own website.`,
              "aria-label": `${book.country}, ${book.year}: ${book.title}. Opens its own website.`,
              style: {
                "--pen": book.colour,
                "--tall": `${Math.max(Math.round(86 + 30 * (book.pageCount / longest)), 34 + book.country.length * 7)}px`,
              },
            },
            book.country,
          ),
        ),
      ),
    );
  }

  /** @param {string} id @param {string} state */
  markShelf(id, state) {
    $(`#spine-${id}`)?.setAttribute("data-state", state);
  }

  /** @param {boolean} running */
  markBusy(running) {
    if (running === this.busy) return;
    this.busy = running;
    if (running) for (const spine of document.querySelectorAll("#shelf li")) spine.removeAttribute("data-state");
    $("#shelf").classList.toggle("busy", running);
  }

  drawEvents() {
    const events = [...this.library.events].sort((a, b) => a.year - b.year);
    $("#events").replaceChildren(
      ...events.map((event) =>
        el(
          "li",
          {},
          el(
            "button",
            { type: "button", "data-event": event.id, onclick: () => this.openEvent(event.id) },
            el("b", {}, String(event.year)),
            el("span", {}, event.short),
          ),
        ),
      ),
    );
  }

  drawExamples() {
    $("#examples").replaceChildren(
      "Or ask: ",
      ...this.library.examples.map(({ ask, short }) =>
        el("button", { type: "button", class: "plain", onclick: () => this.ask(ask) }, short),
      ),
    );
  }

  render() {
    const { view, sheet } = this.desk;
    const count = $("#sheet-count");
    count.hidden = !sheet.extracts.length;
    count.textContent = String(sheet.extracts.length);
    refreshSheet(this);
    if (!view) return;
    const signature = JSON.stringify([view.kind, view.id, view.question, view.passages.length, view.rows]);
    if (signature === this.drawn) return this.refreshPins();
    this.drawn = signature;
    for (const button of document.querySelectorAll("#events button"))
      button.setAttribute("aria-current", String(button.dataset.event === view.id));
    const event = this.desk.events.get(view.id);
    const books = event ? event.books : [...new Set(view.passages.map((passage) => passage.book))];
    const cols = Math.max(2, books.length);
    const desk = $("#desk");
    const parts = [
      el(
        "div",
        { class: "head" },
        el("p", { class: "when" }, event ? `${event.title}, ${event.when}` : "Asked of the books"),
        el("h2", { class: view.question.length > 58 ? "long" : view.question.length > 32 ? "medium" : "" }, view.question),
        event ? el("p", { class: "verdict" }, event.verdict) : null,
      ),
      this.drawBooks(books, event, cols),
      view.rows.length ? this.drawComparison(books, event, cols) : null,
      event?.note ? el("p", { class: "note" }, event.note) : null,
      this.drawTeaching(event),
    ];
    desk.replaceChildren(...parts.filter(Boolean));
    document.title = `${view.question} | Taught Elsewhere`;
    requestAnimationFrame(() => desk.classList.add("drawn"));
  }

  drawBooks(ids, event, cols) {
    const most = event ? Math.max(...ids.map((id) => event.room[id]?.words ?? 0)) : 0;
    const books = ids.map((id) => this.bookOf.get(id));
    const heads = books.map((book) => {
      const given = event?.room[book.id];
      return el(
        "header",
        { class: "book-head", style: { "--pen": book.colour } },
        el(
          "div",
          {},
          el("h3", {}, el("span", {}, book.country), el("small", {}, String(book.year))),
          el("p", { class: "title" }, book.title),
        ),
        given
          ? el(
              "div",
              { class: "room-given", title: `The ${book.adjective} book gives this event ${given.words.toLocaleString("en")} words.` },
              el("p", {}, el("b", {}, given.words.toLocaleString("en")), given.words === 1 ? "word" : "words"),
              el("div", {
                class: "column",
                "aria-hidden": "true",
                style: { height: `${Math.max(2, Math.round((64 * given.words) / most))}px` },
              }),
            )
          : null,
      );
    });
    const bodies = books.map((book) => {
      const passages = event
        ? this.desk.view.passages.filter((passage) => passage.key === event.lead[book.id])
        : this.desk.view.passages.filter((passage) => passage.book === book.id).slice(0, 2);
      return el(
        "div",
        { class: "book-body", style: { "--pen": book.colour } },
        event?.thin?.[book.id] ? el("p", { class: "thin" }, event.thin[book.id]) : null,
        ...passages.map((passage) => this.drawPassage(passage, book, event)),
      );
    });
    const grid = el("section", { class: "books", style: { "--cols": cols }, "aria-label": "What each book prints" });
    // On a wide screen heads and bodies share rows, so the scans line up. On a narrow one each
    // book keeps its head and body together.
    books.forEach((book, i) => {
      heads[i].style.order = String(i);
      bodies[i].style.order = String(100 + i);
      grid.append(el("article", { class: "book", "aria-label": `${book.country}, ${book.year}` }, heads[i], bodies[i]));
    });
    return grid;
  }

  drawPassage(passage, book, event) {
    const quote = event ? event.quotes[passage.key] : null;
    const page = this.pages.get(`${book.id}:${passage.leaf}`);
    const marked = quote ? quote.strips : this.stripsForComparison(passage, page);
    const src = quote ? `scans/${book.id}/${passage.leaf}.webp` : page?.scan.startsWith("http") ? page.scan : `${book.url}/${page?.scan}`;
    // Under a passage found by the agents, show the words they quoted, or its opening.
    const cited = quote ? [] : this.desk.view.rows.map((row) => row.cells[book.id]).filter((cell) => cell?.ref === passage.ref);
    const lines = mergeQuotes(cited.map((cell) => cell.translation || cell.quote)).slice(0, 2);
    const foreign = quote
      ? !!quote.en
      : book.language !== "en" && (lines.length ? cited.some((cell) => cell.translation) : !!passage.translation);
    const plain = quote
      ? (quote.en ?? quote.text)
      : lines.length
        ? lines.map((line) => `\u201c${line}\u201d`).join(" ")
        : excerpt(clip(passage.translation || passage.text, 260));
    const said = typeset(plain, foreign ? "en" : book.language);
    const scan = scanCrop({
      src,
      ratio: quote ? quote.ratio : page.ratio,
      frame: quote ? quote.frame : page.body,
      strips: marked.length ? marked : passage.strips.slice(0, 7),
      alt: `Page ${passage.page} of the ${book.adjective} book. It reads: ${clip(quote?.text ?? passage.text, 300)}`,
      onclick: () => this.showPage({ src, strips: marked, book, passage }),
    });
    if (!marked.length) for (const mark of scan.querySelectorAll("i")) mark.remove();
    return el(
      "div",
      { class: "passage" },
      scan,
      el(
        "p",
        { class: `said${foreign ? " translated" : ""}`, lang: foreign ? "en" : book.language },
        quote && !foreign ? `\u201c${said}\u201d` : said,
      ),
      el(
        "p",
        { class: "passage-foot" },
        el(
          "a",
          { href: `${book.url}/#${passage.ref}`, target: "_blank", rel: "noopener" },
          passage.page ? `Page ${passage.page} on its own shelf` : "On its own shelf",
        ),
        el(
          "button",
          { type: "button", class: "plain pin", "data-key": passage.key, onclick: () => this.desk.toggleExtract(passage.key) },
          this.desk.onSheet(passage.key) ? "On the class sheet" : "Add to class sheet",
        ),
      ),
    );
  }

  /** Where the quotations of the comparison sit on a page fetched from its shelf. */
  stripsForComparison(passage, page) {
    if (!page) return [];
    const words = page.words.map(([t, x0, y0, x1, y1, l]) => ({ t, b: [x0, y0, x1, y1], l }));
    const quotes = this.desk.view.rows.flatMap((row) => Object.values(row.cells)).filter((cell) => cell.ref === passage.ref);
    const out = [];
    for (const { quote } of quotes) {
      const found = locate(quote, words);
      if (found) out.push(...stripsOf(belonging(quote, words.slice(found.from, found.to + 1)), words));
    }
    return out;
  }

  refreshPins() {
    for (const pin of document.querySelectorAll(".pin"))
      pin.textContent = this.desk.onSheet(pin.dataset.key) ? "On the class sheet" : "Add to class sheet";
  }

  drawComparison(ids, event, cols) {
    return el(
      "section",
      { class: "compare", style: { "--cols": cols }, "aria-label": "The books compared" },
      ...this.desk.view.rows.map((row) =>
        el(
          "div",
          { class: "row" },
          el("h3", {}, row.ask),
          el(
            "div",
            { class: "cells" },
            ...ids.map((id) => {
              const book = this.bookOf.get(id);
              const cell = row.cells[id];
              const style = { "--pen": book.colour };
              if (!cell)
                return el(
                  "div",
                  { class: "cell none", style },
                  el("p", { class: "says", "data-country": book.country }, event ? "Does not say." : "No quotation here."),
                );
              return el(
                "div",
                { class: "cell", style },
                el("p", { class: "says", "data-country": book.country }, el("span", { class: "mark" }, cell.says)),
                el(
                  "q",
                  { lang: cell.translation ? "en" : book.language },
                  clip(typeset(cell.translation || cell.quote, cell.translation ? "en" : book.language), 190),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }

  drawTeaching(event) {
    return el(
      "section",
      { class: "teach", "aria-label": "For the classroom" },
      event
        ? el(
            "div",
            {},
            el("h3", {}, "Three questions for the class"),
            el("ol", {}, ...event.discuss.map((question) => el("li", {}, question))),
          )
        : el("div", {}, el("h3", {}, "Take it to class"), el("p", {}, "Add passages to the class sheet, then print it.")),
      el(
        "div",
        { class: "make" },
        el("h3", {}, "One page to print"),
        el("p", {}, "The extracts with their page numbers, the questions, and lines to write on."),
        el("button", { type: "button", class: "big", onclick: () => (this.desk.startSheet(), this.showSheet()) }, "Make the class sheet"),
      ),
    );
  }

  /** @param {{src: string, strips: number[][], book: any, passage: any}} page */
  showPage({ src, strips, book, passage }) {
    const dialog = $("#page-view");
    const full = el(
      "div",
      { class: "full", style: { "--pen": book.colour } },
      el("img", { src, alt: `Page ${passage.page} of ${book.title}` }),
      ...strips.map((s) =>
        el("i", {
          style: {
            left: `${(s[0] - 3) / 10}%`,
            top: `${(s[1] - 2) / 10}%`,
            width: `${(s[2] - s[0] + 6) / 10}%`,
            height: `${(s[3] - s[1] + 4) / 10}%`,
          },
        }),
      ),
    );
    dialog.replaceChildren(
      el(
        "div",
        { class: "bar" },
        el("strong", {}, `${book.title}, ${book.year}, page ${passage.page}`),
        el("a", { href: `${book.url}/#${passage.ref}`, target: "_blank", rel: "noopener" }, "Read on, on its own shelf"),
        el("button", { type: "button", class: "plain", onclick: () => dialog.close() }, "Close"),
      ),
      full,
    );
    dialog.showModal();
  }
}

export const room = new Room();
