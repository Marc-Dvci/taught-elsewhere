// The book on this shelf: its passages, its pages and its search. The page, the page's agent
// and the bridge that serves other sites all read the book through this module.

import { FIND_PASSAGES, findPassages } from "./core/librarian.mjs";
import { BookIndex } from "./core/search.mjs";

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
  static async findPassages(args) {
    return findPassages(await Book.open(), args, sessionStore(), Date.now());
  }
}

export const FIND = { ...FIND_PASSAGES, execute: Book.findPassages };
