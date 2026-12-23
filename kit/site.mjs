// Build one shelf: a complete agentic website around one schoolbook. The ten sites of this
// project and every shelf made with the kit go through these functions.

import { cp, mkdir, readdir, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { manifest, shelfNetwork } from "../scripts/networks.mjs";

const run = promisify(execFile);
const ROOT = new URL("../", import.meta.url);
// Only a server-side runner uses these two, so the published sites leave them out.
const UNUSED = ["agent-runner.bundle.js", "langchain-runner.mjs"];

const PUBLIC_HEADERS = (name) => `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: http://localhost:* http://127.0.0.1:*; font-src 'self'; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-src https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'
/agent-manifest.json
  Access-Control-Allow-Origin: *
/${name}.network.json
  Access-Control-Allow-Origin: *
/links.json
  Access-Control-Allow-Origin: *
/agent-mcp.json
  Access-Control-Allow-Origin: *
/.well-known/*
  Access-Control-Allow-Origin: *
/book.json
  Access-Control-Allow-Origin: *
/text/*
  Access-Control-Allow-Origin: *
/scans/*
  Access-Control-Allow-Origin: *
/runtime/sandbox-worker.js
  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'
`;

const FUNCTION = `import { answer } from "../../../../core/guide.mjs";
import index from "../../../../guide-index.json" with { type: "json" };

export const onRequest = ({ request }) => answer(request, index);
`;

/** Straight quotation marks in the prose become printed ones. */
export const printed = (value) => {
  if (typeof value === "string") return value.replace(/(^|[\s([])"/g, "$1\u201c").replace(/"/g, "\u201d");
  if (Array.isArray(value)) return value.map(printed);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, key === "quotes" || key === "extent" ? entry : printed(entry)]),
    );
  return value;
};

export const json = (path, value, pretty = false) => writeFile(path, `${JSON.stringify(value, null, pretty ? 2 : undefined)}\n`);

/** Files every site needs: runtime, core, guide, headers. */
export async function common(site, name, index, mode) {
  await mkdir(site, { recursive: true });
  const publicDir = new URL("public/", site);
  await mkdir(publicDir, { recursive: true });
  await cp(new URL("vendor/agentic-web/runtime/", ROOT), new URL("runtime/", publicDir), {
    recursive: true,
    filter: (path) => !UNUSED.some((file) => path.endsWith(file)),
  });
  await cp(new URL("core/", ROOT), new URL("core/", publicDir), { recursive: true });
  await cp(new URL("room/fonts/", ROOT), new URL("fonts/", publicDir), { recursive: true });
  await cp(new URL("room/base.css", ROOT), new URL("base.css", publicDir));
  for (const file of ["assistant.js", "progress.js"]) await cp(new URL(`room/${file}`, ROOT), new URL(file, publicDir));
  await mkdir(new URL("functions/guide/v1/chat/", site), { recursive: true });
  await writeFile(new URL("functions/guide/v1/chat/completions.js", site), FUNCTION);
  await cp(new URL("core/", ROOT), new URL("core/", site), { recursive: true });
  await json(new URL("guide-index.json", site), index);
  const headers = PUBLIC_HEADERS(name);
  // A published site loads nothing from the visitor's computer, and may still talk to a model
  // server running there, for a visitor who keeps the model on their own machine.
  const LOCAL = " http://localhost:* http://127.0.0.1:*";
  const published = headers
    .split(";")
    .map((directive) => (directive.includes("connect-src") ? directive : directive.replaceAll(LOCAL, "")))
    .join(";");
  await writeFile(new URL("_headers", publicDir), mode === "local" ? headers : published);
  return publicDir;
}

/** Write the network and run the official builder and its checks on it. */
export async function network(publicDir, name, definition, site) {
  await writeFile(new URL(`${name}.hocon`, publicDir), `${JSON.stringify(definition, null, 2)}\n`);
  await json(new URL("agent-manifest.json", publicDir), manifest({ name, samples: definition.metadata.sample_queries, ...site }), true);
  await json(new URL("links.json", publicDir), { version: 1, networks: { [name]: {} } }, true);
  const args = [
    fileURLToPath(new URL("vendor/agentic-web/scripts/build_network.mjs", ROOT)),
    fileURLToPath(new URL(`${name}.hocon`, publicDir)),
    "--manifest",
    fileURLToPath(new URL("agent-manifest.json", publicDir)),
  ];
  try {
    const { stdout } = await run(process.execPath, args);
    if (process.env.VERBOSE) console.log(stdout);
  } catch (error) {
    throw new Error(`The network ${name} does not pass the official builder:\n${error.stdout ?? ""}${error.stderr ?? ""}`, {
      cause: error,
    });
  }
}

/** Left and right edge of the text on a page, so a crop shows the text and not the table. */
export function frameOf(page) {
  if (page.words.every((word) => word.b[2] === 0)) return [0, 1000];
  const lefts = page.words.map((word) => word.b[0]).sort((a, b) => a - b);
  const rights = page.words.map((word) => word.b[2]).sort((a, b) => a - b);
  return [lefts[Math.floor(lefts.length * 0.01)], rights[Math.floor(rights.length * 0.99)]];
}

/**
 * @param {{library: {events: any[], pages: Map<string, any[]>, passages: Map<string, any[]>}, book: any, index: any, dist: URL, mode: string}} input
 */
/**
 * @param {{library: any, book: any, index: any, dist: URL, mode: string, scans?: string}} options
 *   `scans` names an optional folder holding `<book id>/<leaf>.webp` for every page, so the shelf
 *   hosts its whole book instead of pointing at the library's own images.
 */
export async function buildShelf({ library, book, index, dist, mode, scans: extra = "" }) {
  const site = new URL(`${book.site}/`, dist);
  const publicDir = await common(site, book.network, index, mode);
  await cp(new URL("shelf/", ROOT), publicDir, { recursive: true });
  const { samples, ...about } = book;
  const events = library.events
    .filter((event) => event.lead[book.id])
    .map((event) => ({
      id: event.id,
      title: event.title,
      year: event.year,
      ref: library.passages
        .get(book.id)
        .find(
          (p) =>
            p.leaf === event.quotes[event.lead[book.id]].leaf &&
            p.from <= event.quotes[event.lead[book.id]].span[0] &&
            p.to >= event.quotes[event.lead[book.id]].span[1],
        ).ref,
    }));
  await json(new URL("book.json", publicDir), { ...about, events });
  await mkdir(new URL("text/pages/", publicDir), { recursive: true });
  const passages = library.passages.get(book.id);
  const pages = library.pages.get(book.id);
  const printed = new Map(pages.map((page) => [page.leaf, page.printed]));
  await json(
    new URL("text/passages.json", publicDir),
    passages.map(({ ref, leaf, text, checked, head }) => ({
      ref,
      page: printed.get(leaf),
      text,
      ...(checked ? { checked } : {}),
      ...(head ? { head } : {}),
    })),
  );
  const folders = [new URL(`books/${book.id}/scans/`, ROOT), ...(extra ? [new URL(`${book.id}/`, pathToFileURL(`${extra}/`))] : [])].filter(
    (folder) => existsSync(folder),
  );
  const scans = new Set((await Promise.all(folders.map((folder) => readdir(folder)))).flat());
  await Promise.all(
    pages.map((page, i) =>
      json(new URL(`text/pages/${page.leaf}.json`, publicDir), {
        leaf: page.leaf,
        page: page.printed,
        ratio: page.ratio,
        frame: frameOf({ words: [...page.words, ...page.margin] }),
        body: frameOf(page),
        scan: scans.has(`${page.leaf}.webp`)
          ? `scans/${page.leaf}.webp`
          : `https://archive.org/download/${book.archive}/page/leaf${page.leaf}_w1000.jpg`,
        before: pages[i - 1]?.leaf ?? null,
        after: pages[i + 1]?.leaf ?? null,
        passages: passages
          .filter((passage) => passage.leaf === page.leaf)
          .map(({ ref, from, to, text, checked }) => ({ ref, text, checked, strips: stripsOf(page, from, to) })),
        words: page.words.map(({ t, b, l }) => [t, ...b, l]),
      }),
    ),
  );
  for (const folder of folders) await cp(folder, new URL("scans/", publicDir), { recursive: true });
  await network(publicDir, book.network, shelfNetwork(book), {
    frontMan: "librarian",
    brand: `${book.title}, ${book.year}`,
    description: `Ask what this schoolbook told the children of ${book.country}.`,
    url: book.url,
    colour: "#3a2a8c",
    actions: ["find_passages", "turn_to"],
    peers: [],
    note: "This shelf asks no other site. Every site may ask it.",
  });
}

function stripsOf(page, from, to) {
  const lines = new Map();
  for (const { b, l } of page.words.slice(from, to + 1)) {
    const strip = lines.get(l) ?? [...b];
    lines.set(l, [Math.min(strip[0], b[0]), Math.min(strip[1], b[1]), Math.max(strip[2], b[2]), Math.max(strip[3], b[3])]);
  }
  return [...lines.values()];
}

/** @param {any[]} pages */
export function numbers(pages) {
  const printed = pages.map((page) => Number(page.printed)).filter(Boolean);
  return {
    pageCount: pages.length,
    wordCount: pages.reduce((sum, page) => sum + page.words.length, 0),
    firstPage: Math.min(...printed),
    lastPage: Math.max(...printed),
  };
}
