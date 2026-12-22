// How often the search alone puts an answering page among its first results. No model, no network.
//
//   node eval/search.mjs

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { BookIndex } from "../core/search.mjs";
import { loadLibrary } from "../scripts/library.mjs";

/** @returns {Promise<{id: string, rank: number, top: string[]}[]>} rank 0 means not in the first five */
export async function ranks() {
  const { questions } = JSON.parse(await readFile(new URL("questions.json", import.meta.url), "utf8"));
  const library = await loadLibrary();
  const books = new Map(library.books.map(({ id }) => [id, new BookIndex(library.passages.get(id))]));
  return questions
    .filter((question) => question.leaves.length)
    .map(({ id, book, words, leaves }) => {
      const top = books
        .get(book)
        .search(words, 5)
        .map((passage) => passage.ref);
      return { id, rank: top.findIndex((ref) => leaves.includes(Number(ref.split(":")[1]))) + 1, top };
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const list = await ranks();
  for (const { id, rank, top } of list) if (rank !== 1) console.log(`${id.padEnd(18)} rank ${rank || "none"}  ${top.join(" ")}`);
  console.log(
    `first result ${list.filter(({ rank }) => rank === 1).length}/${list.length}, first five ${list.filter(({ rank }) => rank).length}/${list.length}`,
  );
}
