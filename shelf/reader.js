// The shelf's page: search the book, turn its pages, highlight a passage.

import { Book } from "./book.js";
import { clip } from "./core/text.mjs";

const $ = (selector) => document.querySelector(selector);
const make = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text ?? "" }, props);

class Reader {
  constructor() {
    this.page = null;
    this.ready = this.start();
  }

  async start() {
    this.book = await Book.open();
    const { about } = this.book;
    document.documentElement.style.setProperty("--pen", about.colour);
    document.title = `${about.title}, ${about.country}, ${about.year}`;
    const title = make("span", about.title, { lang: about.language });
    $("#title").replaceChildren(title);
    $("#byline").textContent = `${about.author}. ${about.publisher}, ${about.year}.`;
    $("#facts").replaceChildren(
      ...[
        ["Read by", about.readers],
        ["Standing", about.approval],
        ["Language", about.languageName],
        ["Length", `${about.pageCount} pages with text, ${about.wordCount.toLocaleString("en")} words`],
      ].map(([term, value]) => {
        const group = document.createElement("div");
        group.append(make("dt", term), make("dd", value));
        return group;
      }),
    );
    $("#room-link").href = `${about.roomUrl}/`;
    $("#network-url").textContent = `${about.url}/${about.network}`;
    $("#holder").textContent = `In the public domain. ${about.rights}. Scan: ${about.holder}.`;
    const first = about.events[0];
    $("#words").placeholder = first ? first.title.replace(/^The /, "") : "";
    $("#search").addEventListener("submit", (event) => {
      event.preventDefault();
      this.search($("#words").value);
    });
    $("#before").addEventListener("click", () => this.page?.before !== null && this.open(this.page.before));
    $("#after").addEventListener("click", () => this.page?.after !== null && this.open(this.page.after));
    window.addEventListener("hashchange", () => this.fromHash());
    this.list(
      about.events.map((event) => ({
        ref: event.ref,
        label: `${event.title}, ${event.year}`,
        text: this.book.passages.find((passage) => passage.ref === event.ref)?.text ?? "",
      })),
    );
    $("#count").textContent = first ? "Events compared in the reading room:" : "";
    this.first = !location.hash;
    if (!(await this.fromHash()))
      await (first ? this.show(first.ref, { quiet: true }) : this.open(Number(this.book.passages[0].ref.split(":")[1])));
    this.first = false;
    return about;
  }

  async fromHash() {
    const ref = decodeURIComponent(location.hash.slice(1));
    if (!/^[a-z]+:\d+:\d+$/.test(ref)) return false;
    return (await this.show(ref, { quiet: true })).ok;
  }

  /** @param {string} words */
  search(words) {
    const found = this.book.find(words, 12);
    $("#count").textContent = found.length
      ? `${found.length} best passages for \u201c${words}\u201d`
      : `Nothing for \u201c${words}\u201d. The book is printed in ${this.book.about.languageName}.`;
    this.list(found.map(({ ref, page, text }) => ({ ref, label: page ? `Page ${page}` : "Unnumbered page", text })));
  }

  list(entries) {
    $("#results").replaceChildren(
      ...entries.map(({ ref, label, text }) => {
        const button = make("button", "", { type: "button" });
        button.append(make("b", label), document.createTextNode(clip(text, 170)));
        button.addEventListener("click", () => this.show(ref));
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
  }

  /**
   * Open the page that holds a passage and highlight the passage.
   *
   * @param {string} ref
   * @param {{quiet?: boolean}} [options]
   */
  async show(ref, { quiet = false } = {}) {
    if (!this.book) await this.ready;
    const passage = this.book.passages.find((entry) => entry.ref === ref);
    if (!passage) return { ok: false, reason: "This book has no passage with this ref. Take it from a search result." };
    await this.open(Number(ref.split(":")[1]), ref);
    if (!quiet) history.replaceState(null, "", `#${ref}`);
    return { ok: true, page: passage.page, showing: clip(passage.text, 200) };
  }

  /** @param {number} leaf @param {string} [ref] */
  async open(leaf, ref = "") {
    const page = await Book.page(leaf);
    this.page = page;
    const { about } = this.book;
    $("#page-title").textContent = page.page ? `Page ${page.page}` : "Unnumbered page";
    $("#before").disabled = page.before === null;
    $("#after").disabled = page.after === null;
    const image = make("img", "", { src: page.scan, alt: `Scan of page ${page.page} of ${about.title}. Its text follows below.` });
    // Show the printed part of the page, without wide blank borders.
    const bottom = Math.min(1000, Math.max(300, ...page.words.map((word) => word[4])) + 45);
    const [x0, x1, y1] = [Math.max(0, page.frame[0] - 55), Math.min(1000, page.frame[1] + 55), bottom];
    const [w, h] = [x1 - x0, y1];
    $("#page").style.aspectRatio = `${w} / ${h * page.ratio}`;
    Object.assign(image.style, { width: `${100000 / w}%`, height: `${100000 / h}%`, left: `${(-100 * x0) / w}%` });
    const strips = page.passages.find((passage) => passage.ref === ref)?.strips ?? [];
    const marks = strips.map((s) => {
      const mark = document.createElement("i");
      Object.assign(mark.style, {
        left: `${(100 * (s[0] - 3 - x0)) / w}%`,
        top: `${(100 * (s[1] - 2)) / h}%`,
        width: `${(100 * (s[2] - s[0] + 6)) / w}%`,
        height: `${(100 * (s[3] - s[1] + 4)) / h}%`,
      });
      return mark;
    });
    $("#page").replaceChildren(image, ...marks);
    if (marks.length && !this.first) marks[0].scrollIntoView({ block: "center" });
    $("#text").lang = about.language;
    $("#text").replaceChildren(
      ...page.passages.map((passage) => make("p", passage.text, { className: passage.ref === ref ? "here" : "" })),
    );
  }
}

export const reader = new Reader();
