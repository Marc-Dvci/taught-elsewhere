import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { belonging, checkQuote, distance, locate, strips } from "../../core/quote.mjs";

const PAGE =
  "Les Anglais allaient être battus; mais voici qu'on entend une fusillade et une canonnade. C'était une armée prussienne qui arrivait au secours des Anglais.";
const word = (t, l, x0, x1) => ({ t, l, b: [x0, l * 20, x1, l * 20 + 15] });

describe("checkQuote", () => {
  it("accepts words that are on the page, whatever their case, accents and punctuation", () => {
    assert.deepEqual(checkQuote("les anglais ALLAIENT etre battus, mais voici", PAGE), { ok: true });
  });

  it("refuses one changed word and says where the page differs", () => {
    const verdict = checkQuote("Les Anglais allaient être vainqueurs; mais voici", PAGE);
    assert.equal(verdict.ok, false);
    assert.match(verdict.reason, /vainqueurs/);
  });

  it("refuses words in another order", () => {
    assert.equal(checkQuote("battus allaient être Les Anglais", PAGE).ok, false);
  });

  it("refuses a quotation with a gap", () => {
    assert.match(checkQuote("Les Anglais allaient ... au secours des Anglais", PAGE).reason, /unbroken/);
    assert.match(checkQuote("Les Anglais allaient \u2026 au secours des Anglais", PAGE).reason, /unbroken/);
  });

  it("refuses a quotation of one or two words", () => {
    assert.match(checkQuote("Les Anglais", PAGE).reason, /at least 3 words/);
  });

  it("refuses part of a word at either end", () => {
    assert.equal(checkQuote("glais allaient être battus", PAGE).ok, false);
    assert.equal(checkQuote("Les Anglais allaient être batt", PAGE).ok, false);
  });

  it("refuses a translation offered as the original", () => {
    assert.equal(checkQuote("The English were about to be beaten", PAGE).ok, false);
  });

  it("accepts every unbroken run of three or more words of a page", () => {
    const list = PAGE.split(" ");
    fc.assert(
      fc.property(
        fc.nat(list.length - 4),
        fc.integer({ min: 4, max: 14 }),
        (from, length) => checkQuote(list.slice(from, from + length).join(" "), PAGE).ok || list.slice(from, from + length).length < 4,
      ),
    );
  });

  it("refuses every run in which one word was swapped for a stranger", () => {
    const list = PAGE.split(" ");
    fc.assert(
      fc.property(fc.nat(list.length - 8), fc.nat(6), (from, at) => {
        const run = list.slice(from, from + 7);
        run[at] = "zanzibar";
        return !checkQuote(run.join(" "), PAGE).ok;
      }),
    );
  });
});

describe("locate", () => {
  const words = "But at last he carne, though his men did not get into action till about 4.30 p.m."
    .split(" ")
    .map((t, i) => word(t, Math.floor(i / 6), (i % 6) * 100, (i % 6) * 100 + 90));

  it("finds a quotation in spite of the scanner's slips", () => {
    const found = locate("But at last he came, though his men did not get into action", words);
    assert.deepEqual([found.from, found.to], [0, 12]);
    assert.ok(found.score > 0.9);
  });

  it("finds nothing for words of another page", () => {
    assert.equal(locate("El pueblo americano había cometido un gran crimen", words), null);
  });

  it("finds a quotation whose first word the scanner spoiled", () => {
    const spoiled = [
      word("ITous", 0, 0, 90),
      ...["les", "Français", "doivent", "aimer"].map((t, i) => word(t, 0, 100 + i * 100, 190 + i * 100)),
    ];
    assert.equal(locate("Tous les Français doivent aimer", spoiled).from, 0);
  });
});

describe("highlight strips", () => {
  it("draws one strip for each printed line", () => {
    const run = [word("a", 0, 100, 190), word("b", 0, 200, 290), word("c", 1, 100, 190)];
    assert.deepEqual(strips(run), [
      [100, 0, 290, 15],
      [100, 20, 190, 35],
    ]);
  });

  it("leaves a margin note out of the highlight", () => {
    const run = [word("Our", 0, 0, 50), word("American", 0, 60, 150), word("1776.", 0, 900, 990), word("colonies", 0, 160, 250)];
    assert.deepEqual(
      belonging("Our American colonies", run).map((w) => w.t),
      ["Our", "American", "colonies"],
    );
  });
});

describe("distance", () => {
  it("counts letters changed, added or dropped", () => {
    assert.equal(distance("came", "carne"), 2);
    assert.equal(distance("", "abc"), 3);
    assert.equal(distance("same", "same"), 0);
  });

  it("is the same in both directions", () => {
    fc.assert(fc.property(fc.string({ maxLength: 12 }), fc.string({ maxLength: 12 }), (a, b) => distance(a, b) === distance(b, a)));
  });
});
