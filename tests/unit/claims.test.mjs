// What the site says about the books, checked against the books.

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { loadLibrary, readJson } from "../../scripts/library.mjs";
import { checkQuote } from "../../core/quote.mjs";
import { BookIndex, terms } from "../../core/search.mjs";
import { fold } from "../../core/text.mjs";

let library;
const textOf = (id) =>
  ` ${library.passages
    .get(id)
    .map((passage) => fold(passage.text))
    .join(" ")} `;
const event = (id) => library.events.find((entry) => entry.id === id);

before(async () => {
  library = await loadLibrary();
});

describe("the library", () => {
  it("holds nine schoolbooks from eight countries and ten prepared events", () => {
    assert.equal(library.books.length, 9);
    const countries = new Set(library.books.map((book) => (["Ontario", "Québec"].includes(book.country) ? "Canada" : book.country)));
    assert.equal(countries.size, 8);
    assert.equal(library.events.length, 10);
  });

  it("places every quotation on its page", () => {
    assert.deepEqual(library.problems, []);
    for (const entry of library.events)
      for (const [key, quote] of Object.entries(entry.quotes)) assert.ok(quote.strips.length > 0, `${entry.id} ${key}`);
  });

  it("finds every quotation word for word in the passage it cites", () => {
    let checked = 0;
    for (const entry of library.events) {
      for (const [key, quote] of Object.entries(entry.quotes)) {
        const passage = library.passages
          .get(quote.book)
          .find((p) => p.leaf === quote.leaf && p.from <= quote.span[0] && p.to >= quote.span[1]);
        assert.ok(passage, `${entry.id} ${key} sits inside one passage`);
        assert.deepEqual(checkQuote(quote.text, passage.text), { ok: true }, `${entry.id} ${key}`);
        checked += 1;
      }
    }
    assert.equal(checked, 82);
  });

  it("gives a translation with every quotation that is not in English", () => {
    const language = new Map(library.books.map((book) => [book.id, book.language]));
    for (const entry of library.events)
      for (const [key, quote] of Object.entries(entry.quotes))
        assert.equal(Boolean(quote.en), language.get(quote.book) !== "en", `${entry.id} ${key}`);
  });

  it("answers every row of a comparison with a quotation from the right book", () => {
    for (const entry of library.events) {
      for (const row of entry.rows) {
        for (const [book, cell] of Object.entries(row.cells)) {
          if (!cell) continue;
          assert.ok(entry.books.includes(book), `${entry.id}: ${book}`);
          assert.equal(entry.quotes[cell[0]]?.book, book, `${entry.id}: ${cell[0]}`);
        }
      }
    }
  });

  it("prints a page number for every quoted page", () => {
    for (const entry of library.events) for (const quote of Object.values(entry.quotes)) assert.match(quote.page, /^\d+$/);
  });
});

describe("what the books leave out", () => {
  it("the English book never names the War of 1812", () => {
    const text = textOf("en");
    for (const words of ["war of 1812", "ghent", "madison", "brock", "queenston", "lundy s lane", "tecumseh", "new orleans"])
      assert.ok(!text.includes(` ${words} `), words);
  });

  it("the English book uses 1812 only for Napoleon, gas lamps and a steamship", () => {
    const around = [...textOf("en").matchAll(/(?:\S+ ){12}1812(?: \S+){12}/g)].map((match) => match[0]);
    assert.ok(around.length > 0);
    for (const place of around) assert.match(place, /napoleon|russia|europe|castlereagh|canning|gas|steamship|clyde/, place);
  });

  it("the English book gives that war five words, in a passage on Canada", () => {
    assert.equal(event("war-of-1812").room.en.words, 5);
    assert.match(textOf("en"), /had twice repelled american invasions/);
  });

  it("the French book never names Canada, Québec or Montcalm", () => {
    const text = textOf("fr");
    for (const words of ["canada", "quebec", "montcalm", "nouvelle france", "wolfe"]) assert.ok(!text.includes(` ${words} `), words);
  });

  it("the English book never names Alsace, Lorraine or Strasbourg", () => {
    const text = textOf("en");
    for (const words of ["alsace", "lorraine", "strasbourg", "strasburg"]) assert.ok(!text.includes(` ${words} `), words);
  });
});

describe("how much room each book gives", () => {
  it("counts the words between the first and last line of the account", () => {
    const room = event("war-of-1812").room;
    assert.ok(room.ca.words > room.us.words && room.us.words > room.qc.words && room.qc.words > room.en.words);
  });

  it("gives Cromwell in Ireland far more words in the Irish book than in the English one", () => {
    const { ie, en } = event("cromwell-1649").room;
    assert.ok(ie.words > 600 && en.words < 20);
  });
});

describe("the example questions", () => {
  it("search the shelves for real: each translated passage is one the librarian finds", async () => {
    const examples = await readJson("events/examples.json");
    for (const { ask, shelves, translations } of examples) {
      const found = Object.entries(shelves).flatMap(([id, words]) => {
        const list = new BookIndex(library.passages.get(id)).search(terms(`What does your book say about ${words}?`).join(" "), 5);
        assert.ok(list.length, `${ask} ${id}`);
        return list
          .filter((passage) => passage.score >= list[0].score * 0.6)
          .slice(0, 2)
          .map((passage) => passage.ref);
      });
      for (const ref of Object.keys(translations)) assert.ok(found.includes(ref), `${ask} ${ref}`);
      for (const ref of found)
        if (library.books.find((book) => ref.startsWith(`${book.id}:`)).language !== "en")
          assert.ok(translations[ref], `${ref} needs a translation`);
    }
  });
});
