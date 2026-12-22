// What a librarian's search returns. The shelf's page, its bridge to other sites and the
// evaluation all call this.

import { allowSearch } from "./allowance.mjs";
import { clip } from "./text.mjs";

/**
 * @param {{index: import("./search.mjs").BookIndex, about: {country: string, year: number, title: string, languageName: string}}} book
 * @param {{words: string, attempt: number}} args
 * @param {Parameters<typeof allowSearch>[0]} store
 * @param {number} now
 */
export function findPassages({ index, about }, { words, attempt }, store, now) {
  if (!allowSearch(store, now)) {
    return {
      ok: false,
      reason:
        "You have used both searches for this question. Write your answer now, from the passages you already received. Give the one or two refs that come closest.",
    };
  }
  const { country, year, title, languageName } = about;
  const found = index.search(words, 5);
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

export const FIND_PASSAGES = {
  name: "find_passages",
  description:
    "Search this schoolbook. Returns up to five passages, best first, with their ref, printed page number and exact text. One search is usually enough, and two are the limit.",
  effect: "read",
  inputSchema: {
    type: "object",
    properties: {
      words: {
        type: "string",
        minLength: 2,
        maxLength: 160,
        description: "Two to eight words the book would print, in the book's own language: names, places, dates.",
      },
      attempt: {
        type: "integer",
        enum: [1, 2],
        description: "1 for the first search. 2 for the second and last one, made only when the first found nothing that fits.",
      },
    },
    required: ["words", "attempt"],
    additionalProperties: false,
  },
};
