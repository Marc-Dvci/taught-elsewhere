// The book on this shelf: its passages, its pages and its search. The page, the page's agent
// and the bridge that serves other sites all read the book through this module.

import { allowSearch } from "./core/allowance.mjs";
import { BookIndex } from "./core/search.mjs";
import { clip } from "./core/text.mjs";

const BASE = new URL("./", import.meta.url);

/** @param {string} path */
async function load(path) {
  const reply = await fetch(new URL(path, BASE), { credentials: "omit" });
  if (!reply.ok) throw new Error(`Could not read ${path} (${reply.status}).`);
  return reply.json();
}

/** Session storage, or null where the browser refuses it to an embedded frame. */
function sessionStore() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

let ready;

export class Book {
  /** @returns {Promise<Book>} */
  static open() {
    ready ??= Promise.all([load("book.json"), load("text/passages.json")]).then(([about, passages]) => new Book(about, passages));
    return ready;
  }

  constructor(about, passages) {
    this.about = about;
    this.passages = passages;
    this.index = new BookIndex(passages);
  }

  /** @param {number} leaf */
  static page(leaf) {
    return load(`text/pages/${Number(leaf)}.json`);
  }

  /**
   * @param {string} query
   * @param {number} [limit]
   */
  find(query, limit = 5) {
    return this.index.search(query, limit);
  }

  /**
   * Search, in the shape agents get.
   *
   * @param {{words: string, attempt: number}} args
   */
  static async findPassages({ words, attempt }) {
    if (!allowSearch(sessionStore(), Date.now())) {
      return { ok: false, reason: "You have used both searches for this question. Write your answer now, from the passages you already received. Give the one or two refs that come closest." };
    }
    const book = await Book.open();
    const found = book.find(words, 5);
    const { country, year, title, languageName } = book.about;
    return {
      ok: true,
      book: { country, year, title, language: languageName },
      searched: words,
      passages: found.map(({ ref, page, text, score }) => ({ ref, page, score, text: clip(text, 750) })),
      next: found.length
        ? "Now write your answer, one line per passage. A passage that answers in part is good enough."
        : attempt === 1
          ? `None of these words appear in the book. It is printed in ${languageName}. Search once more, as attempt 2, with ${languageName} words and names.`
          : 'That was the last search. Now answer "NOTHING FOUND" and the words you searched.',
    };
  }
}

export const FIND = {
  name: "find_passages",
  description: "Search this schoolbook. Returns up to five passages, best first, with their ref, printed page number and exact text. One search is usually enough, and two are the limit.",
  effect: "read",
  inputSchema: {
    type: "object",
    properties: {
      words: { type: "string", minLength: 2, maxLength: 160, description: "Two to eight words the book would print, in the book's own language: names, places, dates." },
      attempt: { type: "integer", enum: [1, 2], description: "1 for the first search. 2 for the second and last one, made only when the first found nothing that fits." },
    },
    required: ["words", "attempt"],
    additionalProperties: false,
  },
  execute: Book.findPassages,
};
