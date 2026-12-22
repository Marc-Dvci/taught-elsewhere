// Turn the word layer of a scanned book into books/<id>/pages.json.
//
//   node kit/import.mjs <id> <file or Internet Archive identifier> [folder of better readings]
//
// A folder of better readings holds one text file per page, named <id>_<leaf>.txt. See reread.mjs.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { pack, parseDjvu, splitMargin } from "./djvu.mjs";
import { layOut, reread, UNREAD, withoutFurniture } from "./reread.mjs";

/**
 * Fetch the word layer of a book from the Internet Archive.
 *
 * @param {string} identifier
 * @returns {Promise<string>}
 */
export async function fetchDjvu(identifier) {
  const meta = await (await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`)).json();
  const file = (meta.files ?? []).find((entry) => entry.name.endsWith("_djvu.xml"));
  if (!file) throw new Error(`The Internet Archive has no word layer for "${identifier}".`);
  const reply = await fetch(`https://archive.org/download/${identifier}/${encodeURIComponent(file.name)}`);
  if (!reply.ok) throw new Error(`The Internet Archive answered ${reply.status} for "${file.name}".`);
  return reply.text();
}

/**
 * @param {string} id
 * @param {string} source
 * @param {URL | string} folder
 * @param {string} [readings]
 * @param {RegExp | null} [furniture] lines of a reading that the printer added, left out
 */
export async function importBook(id, source, folder, readings = "", furniture = null) {
  const xml = existsSync(source) ? await readFile(source, "utf8") : await fetchDjvu(source);
  const pages = parseDjvu(xml).filter((page) => page.words.length > 0);
  if (!pages.length) throw new Error("No words found in this scan.");
  let improved = 0;
  if (readings) {
    for (const page of pages) {
      const file = `${readings}/${id}_${String(page.leaf).padStart(4, "0")}.txt`;
      if (!existsSync(file)) continue;
      const { body, margin } = splitMargin(page.words);
      const text = withoutFurniture(await readFile(file, "utf8"), furniture);
      const result = reread(body, text, margin);
      if (result.used) page.words = [...result.words, ...margin];
      else if (result.agreement > 0 && result.agreement < UNREAD) page.words = layOut(text);
      else continue;
      improved += 1;
    }
  }
  await mkdir(folder, { recursive: true });
  await writeFile(new URL("pages.json", folder), JSON.stringify(pack(pages)));
  return { id, pages: pages.length, improved, words: pages.reduce((sum, page) => sum + page.words.length, 0) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [id, source, readings] = process.argv.slice(2);
  if (!id || !source) {
    console.error("Usage: node kit/import.mjs <id> <file or Internet Archive identifier>");
    process.exit(2);
  }
  const books = JSON.parse(await readFile(new URL("../books/books.json", import.meta.url), "utf8"));
  const furniture = books.find((book) => book.id === id)?.furniture;
  console.log(
    await importBook(id, source, new URL(`../books/${id}/`, import.meta.url), readings, furniture ? new RegExp(furniture) : null),
  );
}
