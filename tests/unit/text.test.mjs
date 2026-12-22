import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { clip, excerpt, fold, joinLines, mergeQuotes, tidy, typeset, unspeckle, words } from "../../core/text.mjs";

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
