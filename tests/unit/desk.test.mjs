import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Desk } from "../../core/desk.mjs";

const books = [
  { id: "en", country: "England", year: 1911, languageName: "English" },
  { id: "fr", country: "France", year: 1913, languageName: "French" },
];
const events = [
  {
    id: "waterloo",
    title: "The Battle of Waterloo",
    question: "Who won at Waterloo?",
    fact: "Napoleon lost.",
    books: ["en", "fr"],
    lead: { en: "en-1", fr: "fr-1" },
    discuss: ["Which moment?", "Who speaks?"],
    quotes: {
      "en-1": {
        book: "en",
        ref: "en:243:5",
        leaf: 243,
        page: "217",
        text: "we began to advance",
        context: "But soon after seven we began to advance, and the night closed",
        strips: [[1, 2, 3, 4]],
      },
      "fr-1": {
        book: "fr",
        ref: "fr:163:7",
        leaf: 163,
        page: "155",
        text: "Les Anglais allaient être battus",
        en: "The English were about to be beaten",
        context: "Les Anglais allaient être battus; mais voici",
        strips: [[1, 2, 3, 4]],
      },
    },
    rows: [
      { ask: "Who was winning?", cells: { en: ["en-1", "We were."], fr: ["fr-1", "We were."] } },
      { ask: "Who else?", cells: { en: ["en-1", "Nobody."], fr: null } },
    ],
  },
];
const found = [
  { ref: "en:10:1", book: "en", leaf: 10, page: "8", text: "The Romans came to Britain and built roads." },
  { ref: "fr:9:2", book: "fr", leaf: 9, page: "1", text: "Autrefois, notre pays s'appelait la Gaule." },
];

let desk;
let changes;
beforeEach(() => {
  changes = 0;
  desk = new Desk({ books, events }, () => (changes += 1));
});

describe("opening an event", () => {
  it("lays its passages and its comparison", () => {
    const result = desk.open("waterloo");
    assert.equal(result.ok, true);
    assert.deepEqual(
      result.showing.passages.map((p) => p.country),
      ["England", "France"],
    );
    assert.equal(result.showing.comparison.length, 2);
    assert.equal(changes, 1);
  });

  it("leaves out the cell of a book that does not answer", () => {
    desk.open("waterloo");
    assert.deepEqual(Object.keys(desk.view.rows[1].cells), ["en"]);
  });

  it("refuses an unknown event, names the known ones and changes nothing", () => {
    const result = desk.open("agincourt");
    assert.equal(result.ok, false);
    assert.match(result.reason, /waterloo/);
    assert.equal(desk.view, null);
    assert.equal(changes, 0);
  });
});

describe("laying passages", () => {
  it("puts each passage on the desk once", () => {
    desk.lay("Who were the first people?", [...found, found[0]]);
    assert.deepEqual(
      desk.view.passages.map((p) => p.ref),
      ["en:10:1", "fr:9:2"],
    );
  });

  it("refuses an empty list, a ninth passage, a missing question and an unknown book", () => {
    assert.match(desk.lay("Q", []).reason, /No passage/);
    assert.match(
      desk.lay(
        "Q",
        Array.from({ length: 9 }, (_, i) => ({ ...found[0], ref: `en:10:${i}` })),
      ).reason,
      /At most 8/,
    );
    assert.match(desk.lay("  ", found).reason, /question/);
    assert.match(desk.lay("Q", [{ ...found[0], book: "xx" }]).reason, /"xx"/);
    assert.equal(desk.view, null);
  });

  it("accepts exactly eight passages", () => {
    assert.equal(
      desk.lay(
        "Q?",
        Array.from({ length: 8 }, (_, i) => ({ ...found[0], ref: `en:10:${i}` })),
      ).ok,
      true,
    );
  });
});

describe("writing the comparison", () => {
  const row = (cells) => [{ ask: "What did they do?", cells }];

  it("keeps a cell whose quotation is on the page", () => {
    desk.lay("Q?", found);
    const result = desk.compare(row([{ ref: "en:10:1", quote: "came to Britain and built roads", says: "They built." }]));
    assert.deepEqual(result, { ok: true, rows: 1, refused: [] });
    assert.equal(desk.view.rows[0].cells.en.says, "They built.");
  });

  it("leaves out a quotation that is not on the page and tells the agent why", () => {
    desk.lay("Q?", found);
    const result = desk.compare(
      row([
        { ref: "en:10:1", quote: "The Romans conquered Britain and built roads", says: "x" },
        { ref: "fr:9:2", quote: "notre pays s'appelait la Gaule", says: "Gaul." },
      ]),
    );
    assert.equal(result.ok, true);
    assert.equal(result.refused.length, 1);
    assert.match(result.refused[0].reason, /not on the page/);
    assert.deepEqual(Object.keys(desk.view.rows[0].cells), ["fr"]);
  });

  it("asks for the translations that are missing, and keeps what was written", () => {
    desk.lay("Q?", found);
    const result = desk.compare(
      row([
        { ref: "fr:9:2", quote: "notre pays s'appelait la Gaule", says: "Gaul." },
        { ref: "en:10:1", quote: "came to Britain and built roads", says: "Built." },
      ]),
    );
    assert.deepEqual([result.ok, result.untranslated], [true, ["fr:9:2"]]);
    assert.deepEqual(Object.keys(desk.view.rows[0].cells).sort(), ["en", "fr"]);
  });

  it("refuses a quotation taken from another book's passage", () => {
    desk.lay("Q?", found);
    assert.equal(desk.compare(row([{ ref: "en:10:1", quote: "notre pays s'appelait la Gaule", says: "x" }])).ok, false);
  });

  it("refuses a ref that is not on the desk", () => {
    desk.lay("Q?", found);
    assert.match(
      desk.compare(row([{ ref: "en:99:1", quote: "came to Britain and built", says: "x" }])).refused[0].reason,
      /not on the desk/,
    );
  });

  it("keeps the old comparison when nothing new passes", () => {
    desk.open("waterloo");
    const before = desk.view.rows;
    assert.equal(desk.compare(row([{ ref: "en:243:5", quote: "words that nobody printed", says: "x" }])).ok, false);
    assert.equal(desk.view.rows, before);
  });

  it("refuses before anything lies on the desk", () => assert.equal(desk.compare(row([])).ok, false));
});

describe("the class sheet", () => {
  it("starts with one extract per book, the neutral fact and the event's questions", () => {
    desk.open("waterloo");
    assert.equal(desk.startSheet().ok, true);
    assert.deepEqual(
      desk.sheet.extracts.map((e) => e.book),
      ["en", "fr"],
    );
    assert.equal(desk.sheet.intro, "Napoleon lost.");
    assert.deepEqual(desk.sheet.questions, ["Which moment?", "Who speaks?"]);
  });

  it("adds an extract and takes it off again", () => {
    desk.open("waterloo");
    desk.toggleExtract("fr-1");
    assert.equal(desk.onSheet("fr-1"), true);
    desk.toggleExtract("fr-1");
    assert.equal(desk.onSheet("fr-1"), false);
  });

  it("refuses a seventh extract", () => {
    desk.lay(
      "Q?",
      Array.from({ length: 7 }, (_, i) => ({ ...found[0], ref: `en:10:${i}` })),
    );
    for (let i = 0; i < 6; i += 1) assert.equal(desk.toggleExtract(`en:10:${i}`).ok, true);
    assert.match(desk.toggleExtract("en:10:6").reason, /six/);
  });

  it("keeps the extracts when the words are rewritten in another language", () => {
    desk.open("waterloo");
    desk.startSheet();
    const extracts = [...desk.sheet.extracts];
    desk.writeSheet({
      title: "Waterloo",
      language: "French",
      intro: "Deux vieux manuels racontent la bataille.",
      questions: ["Qui parle ?", "", "Quels mots jugent ?"],
    });
    assert.deepEqual(
      desk.sheet.extracts.map((e) => [e.ref, e.text]),
      extracts.map((e) => [e.ref, e.text]),
    );
    assert.deepEqual(desk.sheet.questions, ["Qui parle ?", "Quels mots jugent ?"]);
    assert.equal(desk.sheet.language, "French");
  });

  it("translates the extracts into the language of the sheet and leaves its own language alone", () => {
    desk.open("waterloo");
    desk.writeSheet({
      title: "Waterloo",
      language: "French",
      intro: "Deux vieux manuels.",
      questions: ["Qui ?", "Quoi ?"],
      translations: [{ ref: "en:243:5", text: "nous avons commencé à avancer" }],
    });
    assert.deepEqual(
      desk.sheet.extracts.map((e) => e.translation),
      ["nous avons commencé à avancer", ""],
    );
    assert.deepEqual(
      desk.sheet.extracts.map((e) => e.text),
      ["we began to advance", "Les Anglais allaient être battus"],
    );
  });

  it("refuses a translation of more than the extract, names it and changes nothing", () => {
    desk.open("waterloo");
    desk.startSheet();
    const before = structuredClone(desk.sheet);
    const result = desk.writeSheet({
      title: "Waterloo",
      language: "Spanish",
      intro: "Dos libros viejos.",
      questions: ["¿Quién habla?"],
      translations: [
        {
          ref: "en:243:5",
          text: "Pero poco después de las siete empezamos a avanzar, y la noche terminó con la huida del Emperador francés y de su ejército",
        },
      ],
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /en:243:5/);
    assert.deepEqual(desk.sheet, before);
  });

  it("ends a long extract at a whole sentence, and holds its translation to that length", () => {
    const sentence = "The islands sent sugar to every port of the kingdom. ";
    desk.lay("What did the islands send?", [{ ...found[0], text: sentence.repeat(12).trim() }]);
    desk.startSheet();
    const [{ ref, text }] = desk.sheet.extracts;
    assert.equal(text, sentence.repeat(7).trim());
    const write = (share) =>
      desk.writeSheet({
        title: "Sugar",
        language: "Spanish",
        intro: "Un libro viejo.",
        questions: ["¿Quién habla?"],
        translations: [{ ref, text: "a".repeat(Math.floor(text.length * share)) }],
      }).ok;
    assert.equal(write(1.36), false);
    assert.equal(write(1.34), true);
  });

  it("accepts a translation as long as a language needs", () => {
    desk.open("waterloo");
    const result = desk.writeSheet({
      title: "Waterloo",
      language: "German",
      intro: "Zwei alte Schulbücher.",
      questions: ["Wer spricht?"],
      translations: [{ ref: "fr:163:7", text: "Die Engländer waren im Begriff, geschlagen zu werden" }],
    });
    assert.equal(result.ok, true);
    assert.equal(desk.sheet.extracts[1].translation, "Die Engländer waren im Begriff, geschlagen zu werden");
  });

  it("shows an agent the extracts it will get before the sheet exists", () => {
    desk.open("waterloo");
    assert.deepEqual(
      desk.snapshot().sheet.extracts.map((e) => e.ref),
      ["en:243:5", "fr:163:7"],
    );
    assert.equal(desk.sheet.extracts.length, 0);
  });

  it("is emptied, and says so when it was empty already", () => {
    desk.open("waterloo");
    desk.startSheet();
    assert.equal(desk.clearSheet().ok, true);
    assert.deepEqual(desk.sheet, Desk.emptySheet());
    assert.equal(desk.clearSheet().ok, false);
  });

  it("cannot start from an empty desk", () => assert.equal(desk.startSheet().ok, false));
});

describe("what an agent reads", () => {
  it("is the list of events while the desk is empty", () =>
    assert.deepEqual(desk.snapshot().events, [{ id: "waterloo", title: "The Battle of Waterloo" }]));
  it("holds the checked fact, so a sheet does not repeat a book's mistake", () => {
    desk.open("waterloo");
    assert.equal(desk.snapshot().fact, "Napoleon lost.");
  });
  it("is plain data", () => {
    desk.open("waterloo");
    assert.deepEqual(JSON.parse(JSON.stringify(desk.snapshot())), desk.snapshot());
  });
});
