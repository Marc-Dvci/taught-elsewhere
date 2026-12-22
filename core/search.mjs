// Full-text search over one schoolbook, small enough to run in a hidden frame of the page.

import { words } from "./text.mjs";

const STOP = new Set(
  (
    "the a an of to in on at by for from with and or but not is was were are be been it its this that these those he she " +
    "they them his her their who whom which what when where how why did do does had has have as about into over after " +
    "before say says said tell book books school children war battle " +
    "le la les un une des du de et ou en dans sur par pour que qui ne pas il elle ils elles ce cette ces son sa ses est " +
    "der die das den dem des ein eine einer und oder in im am von zu mit auf ist war waren nicht sich er sie es als " +
    "el los las una unos y o en con por para que no se su sus es fue era lo al del"
  ).split(" "),
);

/**
 * The words of a query that are worth searching for. When a query holds only common words,
 * they are kept.
 *
 * @param {string} query
 * @returns {string[]}
 */
export function terms(query) {
  const all = [...new Set(words(query))];
  const useful = all.filter((word) => word.length > 1 && !STOP.has(word));
  return useful.length ? useful : all;
}

// What a word in the running title of a page is worth, next to the same word in the text.
const TITLE = 0.6;

/**
 * How much a passage counts, by what kind of text it is. Lists name every person and place of
 * the book and tell nothing: questions at the end of a chapter, contents, pictures, index.
 *
 * @param {string} text
 * @param {number} length in words
 * @returns {number}
 */
export function weightOf(text, length) {
  if ((text.match(/\?/g) ?? []).length >= 2) return 0.35;
  const numbers = (text.match(/(?<![\p{L}\d])\d{1,3}(?![\p{L}\d])/gu) ?? []).length;
  if (numbers >= 2 && numbers / length > 0.08) return 0.35;
  return length < 12 ? 0.5 : 1;
}

export class BookIndex {
  /**
   * @param {{ref: string, page: string, text: string, head?: string}[]} passages
   */
  constructor(passages) {
    this.passages = passages;
    /** @type {Map<string, Map<number, number>>} */
    this.postings = new Map();
    this.lengths = passages.map((passage, i) => {
      const list = words(passage.text);
      for (const word of list) {
        let posting = this.postings.get(word);
        if (!posting) this.postings.set(word, (posting = new Map()));
        posting.set(i, (posting.get(i) ?? 0) + 1);
      }
      return list.length;
    });
    // The title at the top of a page says what the page is about, even where the text does not.
    /** @type {Map<string, Set<number>>} */
    this.heads = new Map();
    passages.forEach(({ head }, i) => {
      for (const word of words(head ?? "")) this.heads.set(word, (this.heads.get(word) ?? new Set()).add(i));
    });
    this.weights = passages.map(({ text }, i) => weightOf(text, this.lengths[i]));
    this.average = this.lengths.reduce((sum, n) => sum + n, 0) / Math.max(1, this.lengths.length);
  }

  /**
   * Words of the book that a query word can stand for: itself, longer forms of it
   * (Blucher, Bluchers) and, for a long word, one slip of the scanner.
   *
   * @param {string} term
   * @returns {[string, number][]} each with a weight
   */
  expand(term) {
    const out = [];
    for (const word of new Set([...this.postings.keys(), ...this.heads.keys()])) {
      if (word === term) out.push([word, 1]);
      else if (term.length >= 4 && word.startsWith(term) && word.length <= term.length + 3) out.push([word, 0.7]);
      else if (term.length >= 6 && Math.abs(word.length - term.length) <= 1 && oneSlip(term, word)) out.push([word, 0.6]);
    }
    return out;
  }

  /**
   * @param {string} query
   * @param {number} [limit]
   * @returns {{ref: string, page: string, text: string, score: number, matched: string[]}[]}
   */
  search(query, limit = 6) {
    const list = terms(query);
    const scores = new Map();
    const matched = new Map();
    const total = this.passages.length;
    for (const term of list) {
      const gained = new Map();
      for (const [word, weight] of this.expand(term)) {
        const posting = this.postings.get(word) ?? new Map();
        const idf = Math.log(1 + (total - posting.size + 0.5) / (posting.size + 0.5));
        for (const [i, count] of posting) {
          const norm = count + 1.4 * (0.3 + (0.7 * this.lengths[i]) / this.average);
          gained.set(i, Math.max(gained.get(i) ?? 0, (weight * idf * count * 2.4) / norm));
        }
      }
      const titled = new Map();
      for (const [word, weight] of this.expand(term)) {
        const pages = this.heads.get(word) ?? new Set();
        const idf = Math.log(1 + (total - pages.size + 0.5) / (pages.size + 0.5));
        for (const i of pages) titled.set(i, Math.max(titled.get(i) ?? 0, weight * idf * TITLE));
      }
      for (const [i, gain] of titled) gained.set(i, (gained.get(i) ?? 0) + gain);
      for (const [i, gain] of gained) {
        scores.set(i, (scores.get(i) ?? 0) + gain);
        matched.set(i, [...(matched.get(i) ?? []), term]);
      }
    }
    return [...scores]
      .map(([i, score]) => [i, score * (0.5 + (0.5 * matched.get(i).length) / list.length) * this.weights[i]])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, limit)
      .map(([i, score]) => ({ ...this.passages[i], score: Math.round(score * 100) / 100, matched: matched.get(i) }));
  }

  /**
   * Which words of a list appear nowhere in the book, not even in a longer form.
   *
   * @param {string[]} list
   * @returns {string[]}
   */
  absent(list) {
    return list.filter((entry) => words(entry).some((word) => this.expand(word).length === 0));
  }
}

/**
 * True when two words differ by one letter changed, added or dropped.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function oneSlip(a, b) {
  if (a.length > b.length) return oneSlip(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(a.length === b.length ? i + 1 : i) === b.slice(i + 1);
}
