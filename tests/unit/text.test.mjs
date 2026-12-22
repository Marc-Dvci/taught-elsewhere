import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import {
  asksForSheet,
  changesSheet,
  clip,
  clipSentences,
  excerpt,
  fold,
  joinLines,
  mergeQuotes,
  sheetHistory,
  tidy,
  typeset,
  unspeckle,
  words,
} from "../../core/text.mjs";

describe("asksForSheet", () => {
  it("knows a request about the class sheet, in the room's languages", () => {
    for (const text of [
      "Ask the sheet writer to rewrite the class sheet for 12-year-olds, in French.",
      "Make a class sheet about Waterloo for 14-year-olds, in French.",
      "Une fiche pour la classe, en espagnol",
      "Una hoja para alumnos de 12 años",
      "Ein Arbeitsblatt auf Deutsch, bitte",
    ])
      assert.equal(asksForSheet(text), true, text);
  });
  it("leaves other questions alone", () => {
    for (const text of ["Was Napoleon a hero or a tyrant?", "What did they say about slavery?", "Sheffield in 1850", "", undefined])
      assert.equal(asksForSheet(text), false, String(text));
  });
});

describe("changesSheet", () => {
  it("knows a short message that changes the language, the age or the level", () => {
    for (const text of ["Now in German.", "En français, s'il te plaît", "For 15-year-olds", "simpler please", "Auf Deutsch"])
      assert.equal(changesSheet(text), true, text);
  });
  it("leaves a new question alone", () => {
    for (const text of [
      "Joan of Arc",
      "Thank you",
      "What did the German book say?",
      "Tell me how the French book describes the siege of Orleans in detail",
      "",
      undefined,
    ])
      assert.equal(changesSheet(text), false, String(text));
  });
});

describe("sheetHistory", () => {
  const asked = ["Rewrite the class sheet for 12-year-olds, in Spanish.", "Now in German."];
  it("tells requests already met as done", () => {
    assert.deepEqual(sheetHistory(asked, true), [`The class sheet was already written for this request: ${asked.join(" ")}`]);
  });
  it("carries open requests as they were, and nothing for a first one", () => {
    assert.deepEqual(sheetHistory(asked, false), asked);
    assert.deepEqual(sheetHistory([], true), []);
  });
});

describe("clipSentences", () => {
  const text =
    "Mr. Pitt tried to end the cruel trade. The Whigs ended it in 1833. Their prosperity then declined in every island of the group.";
  it("keeps the whole sentences that fit", () => {
    assert.equal(clipSentences(text, 80), "Mr. Pitt tried to end the cruel trade. The Whigs ended it in 1833.");
    assert.equal(clipSentences(text, 500), text);
  });
  it("sees the end of a sentence after a closing quotation mark", () => {
    const napoleon =
      "Then in 1804 he was 'Emperor of the French'. By this time France had given up all idea of delivering peoples from 'tyrants'.";
    assert.equal(clipSentences(napoleon, 100), "Then in 1804 he was 'Emperor of the French'.");
  });
  it("clips a sentence that does not end in time, and never stops after a title", () => {
    assert.equal(clipSentences(text, 20), "Mr. Pitt tried to\u2026");
  });
});

describe("joinLines", () => {
  it("joins a word broken at the end of a line", () => assert.equal(joinLines(["a head-", "long flight"]), "a headlong flight"));
  it("keeps a hyphen before a capital letter", () => assert.equal(joinLines(["the Anglo-", "Americans"]), "the Anglo- Americans"));
  it("joins words broken by a Fraktur hyphen", () => assert.equal(joinLines(["Schlacht\u2e17", "linie"]), "Schlachtlinie"));
  it("skips empty lines", () => assert.equal(joinLines(["one", "", "two"]), "one two"));
});

describe("fold", () => {
  it("removes case, accents, long s and punctuation", () => {
    assert.equal(fold("Québec, «ÉTÉ»!"), "quebec ete");
    assert.equal(fold("Schlacht \u017fchon"), "schlacht schon");
    assert.equal(fold("Straße, cœur"), "strasse coeur");
  });
  it("gives the same result when folded twice", () => {
    fc.assert(fc.property(fc.string(), (text) => fold(fold(text)) === fold(text)));
  });
});

describe("unspeckle", () => {
  it("drops marks that stand alone and keeps the words", () =>
    assert.equal(unspeckle("des Anglais. - - - La * bataille ' continue"), "des Anglais. La bataille continue"));
  it("puts a lost comma back on its word", () => assert.equal(unspeckle("morts , blessés"), "morts, blessés"));
  it("keeps dashes and quotation marks that belong to the text", () =>
    assert.equal(unspeckle("Waterloo. \u2014 \u00ab Sauve qui peut ! \u00bb"), "Waterloo. \u2014 \u00ab Sauve qui peut ! \u00bb"));
  it("never changes the words themselves", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("alpha", "beta", "42", "*", "-", "'", "gamma,", "."), { maxLength: 20 }),
        (list) => words(unspeckle(list.join(" "))).join(" ") === words(list.join(" ")).join(" "),
      ),
    );
  });
});

describe("clip", () => {
  it("leaves a short text alone", () => assert.equal(clip("short", 10), "short"));
  it("cuts between words and marks the cut", () => assert.equal(clip("one two three four", 16), "one two three\u2026"));
  it("never exceeds the limit", () =>
    fc.assert(fc.property(fc.string(), fc.integer({ min: 2, max: 50 }), (text, max) => clip(text, max).length <= max)));
});

describe("tidy", () => {
  it("turns any missing value into an empty text", () => assert.equal(tidy(undefined), ""));
});

describe("typeset", () => {
  it("closes the space before a semicolon, except in French", () => {
    assert.equal(typeset("the whole country ; but day after day !", "en"), "the whole country; but day after day!");
    assert.equal(typeset("Sauve qui peut ! dit-il", "fr"), "Sauve qui peut ! dit-il");
  });
  it("changes no word", () => fc.assert(fc.property(fc.string(), (text) => fold(typeset(text, "en")) === fold(text))));
});

describe("excerpt", () => {
  it("shows where a quotation starts or stops inside a sentence", () => {
    assert.equal(excerpt("fellows, they loved glory"), "\u2026 fellows, they loved glory \u2026");
    assert.equal(excerpt("The potato crop failed."), "The potato crop failed.");
    assert.equal(excerpt("«Sauve qui peut!»"), "«Sauve qui peut!»");
  });
});

describe("mergeQuotes", () => {
  it("joins two quotations that overlap", () =>
    assert.deepEqual(
      mergeQuotes([
        "Napoleon at Austerlitz. — In the year 1804, Napoleon was elected emperor",
        "In the year 1804, Napoleon was elected emperor by the French people.",
      ]),
      ["Napoleon at Austerlitz. — In the year 1804, Napoleon was elected emperor by the French people."],
    ));
  it("keeps the longer of two quotations when one stands inside the other", () =>
    assert.deepEqual(mergeQuotes(["the greatest soldier", "the greatest soldier that ever lived"]), [
      "the greatest soldier that ever lived",
    ]));
  it("keeps quotations that only share a few words", () =>
    assert.deepEqual(mergeQuotes(["They forgot his tyranny and his folly", "his folly cost France dear"]), [
      "They forgot his tyranny and his folly",
      "his folly cost France dear",
    ]));
  it("says each quotation once", () =>
    assert.deepEqual(mergeQuotes(["we began to advance", "we began to advance", ""]), ["we began to advance"]));
});
