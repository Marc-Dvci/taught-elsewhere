// The kit, from a scan's text layer to a site that other sites can ask.

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, describe, it } from "node:test";
import { makeShelf } from "../../kit/make-shelf.mjs";
import { importBook } from "../../kit/import.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEXT = [
  [
    "1",
    "The river people built their first town on a hill above the water.",
    "They traded salt and cloth with the towns of the coast for many years.",
  ],
  [
    "2",
    "In the year 1300 the king of the coast sent ships up the river.",
    "The river people closed the gates and waited for the winter to come.",
  ],
  [
    "3",
    "When the ice came the ships could not move and the king made peace.",
    "Every child of the river still knows the song about the frozen ships.",
  ],
];
const word = (t, x, y) => `<WORD coords="${x},${y + 30},${x + t.length * 14},${y}">${t}</WORD>`;
const line = (text, y) =>
  `<LINE>${text.split(" ").reduce(([out, x], t) => [out + word(t, x, y), x + t.length * 14 + 12], ["", 120])[0]}</LINE>`;
const XML = `<DjVuXML><BODY>${TEXT.map(([n, a, b], i) => `<OBJECT width="1400" height="2000"><PARAM name="PAGE" value="river_000${i + 5}.djvu"/><HIDDENTEXT><PARAGRAPH>${line(n, 60)}</PARAGRAPH><PARAGRAPH>${line(a, 200)}</PARAGRAPH><PARAGRAPH>${line(b, 300)}</PARAGRAPH></HIDDENTEXT></OBJECT>`).join("")}</BODY></DjVuXML>`;

let folder;
before(async () => {
  folder = await mkdtemp(join(ROOT, ".test-build-"));
  await writeFile(join(folder, "river.xml"), XML);
});
after(() => rm(folder, { recursive: true, force: true }));

const input = () => ({
  source: join(folder, "river.xml"),
  title: "A History of the River",
  author: "A. Teacher",
  country: "Riverland",
  year: 1905,
  language: "en",
  url: "https://river.example",
});

describe("make-shelf", () => {
  it("turns a scan into a complete site that passes the official builder", async () => {
    const made = await makeShelf(input(), pathToFileURL(join(folder, "/")));
    assert.equal(made.network, "https://river.example/riverland_1905");
    assert.equal(made.pages, 3);
    const read = async (path) => JSON.parse(await readFile(new URL(`public/${path}`, made.folder), "utf8"));
    assert.equal((await read("agent-manifest.json")).networks[0].front_man, "librarian");
    assert.match((await read("text/passages.json")).map((passage) => passage.text).join(" "), /frozen ships/);
    assert.equal((await read("text/pages/6.json")).page, "2");
  });

  it("says what is missing, and refuses an unknown language or an insecure address", async () => {
    const out = pathToFileURL(join(folder, "/"));
    await assert.rejects(makeShelf({ ...input(), title: "" }, out), /Missing: title/);
    await assert.rejects(makeShelf({ ...input(), language: "xx" }, out), /Unknown language/);
    await assert.rejects(makeShelf({ ...input(), url: "http://river.example" }, out), /https/);
  });
});

describe("import", () => {
  it("puts a better reading of a page in place of the scanner's words", async () => {
    await writeFile(
      join(folder, "rv_0005.txt"),
      "1\nThe river people built their first town on a hill above the water.\nThey traded salt and silk with the towns of the coast for many years.",
    );
    const result = await importBook("rv", join(folder, "river.xml"), pathToFileURL(join(folder, "/")), folder);
    assert.equal(result.improved, 1);
    assert.match(await readFile(join(folder, "pages.json"), "utf8"), /silk/);
  });
});
