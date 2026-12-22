// Assemble the library from the committed sources: books, page words, events and quotations.

import { readFile } from "node:fs/promises";
import { splitMargin, unpack } from "../kit/djvu.mjs";
import { countWords, passagesOf, printedNumber } from "../core/passages.mjs";
import { belonging, locate, strips } from "../core/quote.mjs";

const ROOT = new URL("../", import.meta.url);

/**
 * Give every page its printed number. The scanner misreads some numbers and picture plates
 * carry none, so a number is believed only when nearby pages count on from it.
 *
 * @param {{leaf: number, printed: string}[]} list
 */
export function numberPages(list) {
  const shifts = list.map((page) => (page.printed ? Number(page.printed) - page.leaf : null));
  const support = shifts.map((shift, i) => {
    if (shift === null) return 0;
    return shifts.slice(Math.max(0, i - 8), i + 9).filter((other) => other === shift).length;
  });
  list.forEach((page, i) => {
    let best = null;
    for (let away = 0; away <= 12 && best === null; away += 1) {
      for (const j of [i - away, i + away]) {
        if (support[j] >= 3 && (best === null || support[j] > support[best])) best = j;
      }
    }
    const number = best === null ? 0 : page.leaf + shifts[best];
    page.printed = number > 0 ? String(number) : "";
  });
}

/** @param {string} path */
export const readJson = async (path) => JSON.parse(await readFile(new URL(path, ROOT), "utf8"));

/**
 * @returns {Promise<{books: any[], events: any[], pages: Map<string, any[]>, passages: Map<string, any[]>, problems: string[]}>}
 */
export async function loadLibrary() {
  const books = await readJson("books/books.json");
  const events = await readJson("events/events.json");
  const problems = [];
  const pages = new Map();
  for (const book of books) {
    const list = unpack(await readJson(`books/${book.id}/pages.json`)).map((page) => {
      const { body, margin } = splitMargin(page.words);
      return { leaf: page.leaf, ratio: page.ratio, printed: printedNumber(page.words), words: body, margin, readings: [] };
    });
    numberPages(list);
    pages.set(book.id, list);
  }
  const at = (id, leaf) => pages.get(id)?.find((page) => page.leaf === leaf);

  for (const event of events) {
    for (const [key, quote] of Object.entries(event.quotes)) {
      const id = key.split("-")[0];
      const page = at(id, quote.leaf);
      const found = page && locate(quote.text, page.words);
      if (!found) {
        problems.push(`${event.id} ${key}: not found on leaf ${quote.leaf}`);
        continue;
      }
      quote.book = id;
      quote.page = page.printed;
      quote.score = Math.round(found.score * 1000) / 1000;
      quote.strips = strips(belonging(quote.text, page.words.slice(found.from, found.to + 1)), page.words);
      quote.span = [found.from, found.to];
      const clash = page.readings.find((r) => found.from <= r.to && found.to >= r.from);
      if (clash && (clash.from !== found.from || clash.to !== found.to))
        problems.push(`${event.id} ${key}: overlaps another quotation on leaf ${quote.leaf}`);
      if (!clash) page.readings.push({ from: found.from, to: found.to, text: quote.text });
    }
    event.room = {};
    for (const [id, [start, end]] of Object.entries(event.extent)) {
      const bound = ([leaf, phrase], last) => {
        const page = at(id, leaf);
        if (!page) return null;
        if (phrase === "___start") return { leaf, at: 0 };
        if (phrase === "___end") return { leaf, at: page.words.length - 1 };
        const found = locate(phrase, page.words);
        return found && { leaf, at: last ? found.to : found.from };
      };
      const [from, to] = [bound(start, false), bound(end, true)];
      if (!from || !to) problems.push(`${event.id} ${id}: extent not found (${from ? end : start})`);
      else event.room[id] = { from, to, words: countWords(pages.get(id), from, to), pages: to.leaf - from.leaf + 1 };
    }
  }
  const passages = new Map(books.map((book) => [book.id, pages.get(book.id).flatMap((page) => passagesOf(book.id, page, page.readings))]));
  return { books, events, pages, passages, problems };
}
