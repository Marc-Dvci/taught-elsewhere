// Put a schoolbook on the agentic web.
//
//   node kit/make-shelf.mjs <Internet Archive identifier or *_djvu.xml file> \
//     --title "Historia patria" --author "Justo Sierra" --country Mexico --year 1922 \
//     --language es --url https://my-book.example [--out shelves]
//
// The result is a folder with a complete website: the book page by page, its search, a
// librarian agent, a manifest, and the bridge that lets every other site ask it.

import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parseDjvu, splitMargin } from "./djvu.mjs";
import { fetchDjvu } from "./import.mjs";
import { buildShelf, numbers } from "./site.mjs";
import { passagesOf, printedNumber } from "../core/passages.mjs";
import { fold } from "../core/text.mjs";
import { numberPages } from "../scripts/library.mjs";

const LANGUAGES = {
  en: "English",
  fr: "French",
  de: "German",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  da: "Danish",
  sv: "Swedish",
  no: "Norwegian",
  pl: "Polish",
  fi: "Finnish",
  cs: "Czech",
  hu: "Hungarian",
  ro: "Romanian",
  la: "Latin",
};
const ROOM = "https://taught-elsewhere.pages.dev";

/**
 * @param {{source: string, title: string, author: string, country: string, year: number, language: string, url: string, archive?: string, publisher?: string, readers?: string, approval?: string, colour?: string}} input
 * @param {URL} out
 */
export async function makeShelf(input, out) {
  const missing = ["source", "title", "author", "country", "year", "language", "url"].filter((name) => !input[name]);
  if (missing.length) throw new Error(`Missing: ${missing.join(", ")}.`);
  if (!LANGUAGES[input.language])
    throw new Error(`Unknown language "${input.language}". Use one of: ${Object.keys(LANGUAGES).join(", ")}.`);
  const origin = new URL(input.url);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(origin.hostname))
    throw new Error("A published shelf needs an https address.");

  const local = existsSync(input.source);
  const xml = local ? await readFile(input.source, "utf8") : await fetchDjvu(input.source);
  const pages = parseDjvu(xml)
    .filter((page) => page.words.length > 0)
    .map((page) => {
      const { body, margin } = splitMargin(page.words);
      return { leaf: page.leaf, ratio: page.ratio, printed: printedNumber(page.words), words: body, margin, readings: [] };
    });
  if (!pages.length) throw new Error("No words found in this scan.");
  numberPages(pages);

  const id =
    fold(input.country)
      .replace(/[^a-z]/g, "")
      .slice(0, 8) || "book";
  const site = `${fold(input.country).replace(/ /g, "-")}-${input.year}`;
  const book = {
    id,
    site,
    network: site.replace(/-/g, "_"),
    country: input.country,
    adjective: input.country,
    language: input.language,
    languageName: LANGUAGES[input.language],
    title: input.title,
    author: input.author,
    year: Number(input.year),
    publisher: input.publisher ?? "",
    readers: input.readers ?? "Schools",
    approval: input.approval ?? "Unknown",
    archive: input.archive ?? (local ? "" : input.source),
    rights: "Checked by the person who published this shelf",
    holder: "Internet Archive",
    colour: input.colour ?? "#ffd84a",
    url: input.url.replace(/\/$/, ""),
    roomUrl: ROOM,
    samples: [
      "Who are the heroes of this book?",
      "What does this book say about its neighbours?",
      `What does this book say about the origins of ${input.country}?`,
    ],
    ...numbers(pages),
  };
  const library = { events: [], pages: new Map([[id, pages]]), passages: new Map([[id, pages.flatMap((page) => passagesOf(id, page))]]) };
  const index = { books: [{ id, network: book.network, country: book.country, adjective: book.adjective, year: book.year }], events: [] };
  await buildShelf({ library, book, index, dist: out, mode: origin.protocol === "https:" ? "production" : "local" });
  return {
    folder: new URL(`${site}/`, out),
    network: `${book.url}/${book.network}`,
    pages: book.pageCount,
    words: book.wordCount,
    passages: library.passages.get(id).length,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(
      ["title", "author", "country", "year", "language", "url", "archive", "publisher", "readers", "approval", "colour", "out"].map(
        (name) => [name, { type: "string" }],
      ),
    ),
  });
  const { out = "shelves", ...rest } = values;
  try {
    const made = await makeShelf(/** @type {any} */ ({ source: positionals[0], ...rest }), pathToFileURL(`${resolve(out)}/`));
    console.log(`Made ${made.folder.pathname}`);
    console.log(`${made.pages} pages, ${made.words} words, ${made.passages} passages.`);
    console.log(`Upload the folder's public/ and functions/ to a static host, such as Cloudflare Pages.`);
    console.log(`Other agentic sites can then add this tool to an agent: ${made.network}`);
  } catch (error) {
    console.error(
      `${/** @type {Error} */ (error).message}\nUsage: node kit/make-shelf.mjs <identifier or file> --title … --author … --country … --year … --language en --url https://…`,
    );
    process.exitCode = 1;
  }
}
