// Build the ten sites into dist/<site>/public, each with its own agent network.
//
//   node scripts/build.mjs [--mode local|production] [--out dist] [--only room,france-1913] [--scans folder]
//
// --scans names a folder of page images, <book id>/<leaf>.webp, that each shelf then hosts.

import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { buildShelf, common, frameOf, json, network, numbers, printed } from "../kit/site.mjs";
import { loadLibrary, readJson } from "./library.mjs";
import { roomNetwork } from "./networks.mjs";

const ROOT = new URL("../", import.meta.url);

/**
 * @param {{mode?: string, out?: string, only?: string, scans?: string}} [options]
 */
export async function build({ mode = "local", out = "dist", only = "", scans = "" } = {}) {
  const library = await loadLibrary();
  if (library.problems.length) throw new Error(`The library has problems:\n${library.problems.join("\n")}`);
  const sites = (await readJson("sites.json"))[mode];
  if (!sites) throw new Error(`Unknown mode "${mode}".`);
  const dist = new URL(`${out}/`, ROOT);
  if (!only) await rm(dist, { recursive: true, force: true });

  library.events = library.events.map((event) => ({ ...printed(event), room: event.room }));
  const books = library.books.map(printed).map((book, i) => ({
    ...book,
    url: sites.shelf.replace("{site}", book.site).replace("{port}", String((sites.firstPort ?? 0) + i)),
    roomUrl: sites.room,
    samples: samplesFor(book, library.events),
    ...numbers(library.pages.get(book.id)),
  }));
  const index = {
    books: books.map(({ id, network, country, adjective, year }) => ({ id, network, country, adjective, year })),
    events: library.events.map(({ id, year, title, question, verdict, keywords, books: ids }) => ({
      id,
      year,
      title,
      question,
      verdict,
      keywords,
      books: ids,
    })),
  };

  const wanted = (name) => !only || only.split(",").includes(name);
  await Promise.all([
    wanted("room") &&
      buildRoom({ library, books, index: { ...index, examples: await readJson("events/examples.json") }, sites, dist, mode }),
    ...books.map((book) => wanted(book.site) && buildShelf({ library, book, index, dist, mode, scans })),
  ]);
  await json(
    new URL("sites.json", dist),
    [{ name: "room", url: sites.room, network: "reading_room" }, ...books.map(({ site, url, network }) => ({ name: site, url, network }))],
    true,
  );
  return { mode, room: sites.room, books };
}

/** @param {any} book @param {any[]} events */
function samplesFor(book, events) {
  const own = events
    .filter((event) => event.lead[book.id])
    .slice(0, 2)
    .map((event) => `What does this book say about ${event.title.replace(/^The /, "the ")}?`);
  return [...own, "Who are the heroes of this book?", "What does this book say about its neighbours?"];
}

async function buildRoom({ library, books, index, sites, dist, mode }) {
  const site = new URL("room/", dist);
  const publicDir = await common(site, "reading_room", index, mode);
  for (const file of await readdir(new URL("room/", ROOT))) {
    if (["fonts"].includes(file)) continue;
    await cp(new URL(`room/${file}`, ROOT), new URL(file, publicDir), { recursive: true });
  }
  const refOf = (quote) => {
    const passage = library.passages
      .get(quote.book)
      .find((entry) => entry.leaf === quote.leaf && entry.from <= quote.span[0] && entry.to >= quote.span[1]);
    if (!passage) throw new Error(`No passage holds the quotation "${quote.text}".`);
    return passage;
  };
  const events = library.events.map(({ keywords, extent, ...event }) => ({
    ...event,
    room: Object.fromEntries(Object.entries(event.room).map(([id, { words, pages }]) => [id, { words, pages }])),
    quotes: Object.fromEntries(
      Object.entries(event.quotes).map(([key, { score, span, ...quote }]) => {
        const passage = refOf({ ...quote, span });
        const page = library.pages.get(quote.book).find((entry) => entry.leaf === quote.leaf);
        return [key, { ...quote, ref: passage.ref, context: passage.text, ratio: page.ratio, frame: frameOf(page) }];
      }),
    ),
  }));
  await mkdir(new URL("data/", publicDir), { recursive: true });
  await json(new URL("data/library.json", publicDir), {
    books,
    events,
    examples: index.examples.map(({ ask, short }) => ({ ask, short })),
    totals: { pages: books.reduce((n, b) => n + b.pageCount, 0), words: books.reduce((n, b) => n + b.wordCount, 0) },
  });
  for (const book of books) {
    const from = new URL(`books/${book.id}/scans/`, ROOT);
    if (existsSync(from)) await cp(from, new URL(`scans/${book.id}/`, publicDir), { recursive: true });
  }
  await network(publicDir, "reading_room", roomNetwork(books, library.events), {
    frontMan: "front_desk",
    brand: "Taught Elsewhere",
    description: "Ask what nine schoolbooks from eight countries told children about an event.",
    url: sites.room,
    colour: "#3a2a8c",
    actions: ["get_desk", "open_event", "lay_passages", "write_comparison", "write_sheet", "clear_sheet"],
    peers: books.map((book) => new URL(book.url).origin),
    note: "The reading room asks nine schoolbook sites, each after the visitor agrees.",
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const option = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 ? process.argv[at + 1] : fallback;
  };
  const started = Date.now();
  const { mode, room, books } = await build({
    mode: option("mode", "local"),
    out: option("out", "dist"),
    only: option("only", ""),
    scans: option("scans", ""),
  });
  console.log(`Built ${books.length + 1} sites for ${mode} in ${((Date.now() - started) / 1000).toFixed(1)} s. Reading room: ${room}`);
}
