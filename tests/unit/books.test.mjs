import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pack, parseDjvu, splitMargin, unpack } from "../../kit/djvu.mjs";
import { AGREEMENT, layOut, plain, reread, withoutFurniture } from "../../kit/reread.mjs";
import { strips as stripsOf } from "../../core/quote.mjs";
import { BookIndex, terms } from "../../core/search.mjs";
import { passagesOf, printedNumber, textOf } from "../../core/passages.mjs";
import { allowSearch, PAUSE_MS } from "../../core/allowance.mjs";
import { findPassages } from "../../core/librarian.mjs";
import { numberPages } from "../../scripts/library.mjs";

const XML = `<DjVuXML><BODY><OBJECT data="x" width="1000" height="2000"><PARAM name="PAGE" value="book_0012.djvu"/><HIDDENTEXT><PAGECOLUMN><REGION>
<PARAGRAPH><LINE><WORD coords="100,140,200,100" x-confidence="9">Tom &amp; </WORD><WORD coords="200,140,400,100">sides, after</WORD></LINE></PARAGRAPH>
<PARAGRAPH><LINE><WORD coords="100,240,200,200">&#233;t&#xE9;</WORD></LINE></PARAGRAPH></REGION></PAGECOLUMN></HIDDENTEXT></OBJECT></BODY></DjVuXML>`;

const line = (l, texts, x = 100, p = 0) => texts.map((t, i) => ({ t, l, p, b: [x + i * 60, 50 + l * 20, x + i * 60 + 50, 65 + l * 20] }));

describe("reading a scan's word layer", () => {
  const [page] = parseDjvu(XML);
  it("keeps the leaf number, the shape of the page and the words in order", () => {
    assert.equal(page.leaf, 12);
    assert.equal(page.ratio, 2);
    assert.deepEqual(
      page.words.map((w) => w.t),
      ["Tom", "&", "sides,", "after", "été"],
    );
  });
  it("gives two words filed as one their own boxes", () => {
    const [sides, after] = page.words.slice(2, 4);
    assert.ok(sides.b[0] === 200 && sides.b[2] < after.b[0] && after.b[2] === 400);
  });
  it("counts boxes in thousandths of the page, from the top", () => assert.deepEqual(page.words[4].b, [100, 100, 200, 120]));
  it("packs and unpacks without loss", () => assert.deepEqual(unpack(pack([page])), [page]));
});

describe("margin notes", () => {
  const body = Array.from({ length: 20 }, (_, l) =>
    line(l, ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"], 200 + (l % 4) * 9),
  ).flat();
  it("are told apart from the body when they stand in a column of their own", () => {
    const notes = [3, 4, 9].map((l) => ({ t: "note", l: 100 + l, p: 9, b: [40, 50 + l * 20, 120, 65 + l * 20] }));
    const { margin } = splitMargin([...body, ...notes]);
    assert.deepEqual(
      margin.map((w) => w.t),
      ["note", "note", "note"],
    );
  });
  it("are not found on a page without them", () => assert.equal(splitMargin(body).margin.length, 0));
  it("are not looked for on a page of a few lines", () => assert.equal(splitMargin(body.slice(0, 50)).margin.length, 0));
});

describe("page numbers", () => {
  it("are read at the head of the page", () => assert.equal(printedNumber(line(0, ["Battle", "of", "Waterloo", "217"])), "217"));
  it("are corrected from their neighbours when the scanner misread one", () => {
    const list = Array.from({ length: 12 }, (_, i) => ({ leaf: 10 + i, printed: String(i + 1) }));
    list[5].printed = "88";
    numberPages(list);
    assert.equal(list[5].printed, "6");
  });
  it("step over picture plates that carry no number", () => {
    const list = Array.from({ length: 16 }, (_, i) => ({ leaf: 10 + i, printed: i < 8 ? String(i + 1) : i < 10 ? "" : String(i - 1) }));
    numberPages(list);
    assert.equal(list[15].printed, "14");
    assert.equal(list[3].printed, "4");
  });
});

describe("passages", () => {
  const page = {
    leaf: 7,
    words: [
      ...line(0, ["A", "short", "head"]),
      ...line(1, "one two three four five six seven eight nine ten".split(" "), 100, 1),
      ...line(2, "eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" "), 100, 2),
    ],
  };
  it("carry a ref made of the book, the leaf and their place", () =>
    assert.deepEqual(
      passagesOf("xx", page).map((p) => p.ref),
      ["xx:7:1", "xx:7:2"],
    ));
  it("cover every word of the page once", () => {
    const parts = passagesOf("xx", page);
    assert.equal(parts[0].from, 0);
    assert.equal(parts.at(-1).to, page.words.length - 1);
    for (let i = 1; i < parts.length; i += 1) assert.equal(parts[i].from, parts[i - 1].to + 1);
  });
  it("leave out the running head with the page number", () => {
    const [first] = passagesOf("xx", {
      leaf: 8,
      words: [
        ...line(0, ["Battle", "of", "Waterloo", "217"]),
        ...line(1, "one two three four five six seven eight nine ten".split(" "), 100, 1),
      ],
    });
    assert.equal(first.text, "one two three four five six seven eight nine ten");
  });
  it("print the checked reading in place of the scanner's", () => {
    const words = line(0, ["The", "Englifh", "vvere", "beaten"]);
    assert.equal(textOf(words, [{ from: 1, to: 2, text: "English were" }]), "The English were beaten");
  });
});

describe("search", () => {
  const index = new BookIndex([
    {
      ref: "a",
      page: "1",
      text: "Wellington waited near Waterloo for Marshal Blücher and his Prussians through a long afternoon of fighting.",
    },
    { ref: "b", page: "2", text: "The harvest failed and the people of the village were hungry all through the winter that followed." },
    { ref: "c", page: "3", text: "Who fought at Waterloo? When did Blücher arrive? What did Wellington say? Where did Napoleon die?" },
  ]);
  it("ranks the account above the list of questions that names the same people", () =>
    assert.equal(index.search("Waterloo Wellington Blücher")[0].ref, "a"));
  it("ignores accents and forgives one slip in a long word", () => {
    assert.equal(index.search("Blucher")[0].ref, "a");
    assert.equal(index.search("Wellingtan")[0].ref, "a");
  });
  it("returns nothing for words the book does not print", () => assert.deepEqual(index.search("submarine"), []));
  it("drops small words from a question", () => assert.deepEqual(terms("What did the book say about Waterloo?"), ["waterloo"]));
  it("names the words that are absent", () => assert.deepEqual(index.absent(["Waterloo", "Madison"]), ["Madison"]));
});

describe("a second reading of a page", () => {
  const words = line(0, "Les Anglais allaient etre bathte mais voici quon cntendune fusillade et Une canonnade".split(" "));
  it("takes the place of the scanner's words and keeps their boxes", () => {
    const result = reread(words, "Les Anglais allaient être battus mais voici qu'on entend une fusillade et une canonnade");
    assert.equal(result.used, true);
    assert.equal(textOf(result.words), "Les Anglais allaient être battus mais voici qu'on entend une fusillade et une canonnade");
    assert.deepEqual(result.words[4].b, words[4].b);
  });
  it("keeps a word the scanner missed as a word of its own, beside the one before it", () => {
    const result = reread(words, "Les Anglais allaient être battus mais voici qu'on entend une fusillade et une canonnade");
    const une = result.words.findIndex((word) => word.t === "une");
    assert.equal(result.words[une - 1].t, "entend");
    assert.deepEqual(result.words[une].b, result.words[une - 1].b);
  });
  it("is turned down when it strays from what the scanner saw", () => {
    const result = reread(words, "La cavalerie de Ney chargea quatre fois et l'Empereur prit la fuite vers Paris le soir");
    assert.ok(result.agreement < AGREEMENT);
    assert.equal(result.used, false);
    assert.equal(result.words, words);
  });
  it("loses the marks a transcriber adds, and nothing else", () => {
    assert.equal(
      plain("# TITRE\n**Recrues pour Montréal.**— la *Capricieuse* des frontières¹ entre, Papineau², le _Canada_, 1er"),
      "TITRE Recrues pour Montréal.— la Capricieuse des frontières entre, Papineau, le Canada, 1er",
    );
  });
  it("stands in for a page the scanner could not read, without inventing places", () => {
    const words = layOut("THE FIRST LINE OF THE PAGE\nwas short.\nThe second paragraph follows here");
    assert.equal(textOf(words), "THE FIRST LINE OF THE PAGE was short. The second paragraph follows here");
    assert.deepEqual([...new Set(words.map((w) => w.p))], [0, 1]);
    assert.deepEqual(stripsOf(words), []);
  });
  it("keeps every word of such a page in its text, where search finds it", () => {
    const words = layOut(Array.from({ length: 20 }, (_, i) => `Line ${i} of a page photographed askew.`).join("\n"));
    assert.deepEqual(splitMargin(words), { body: words, margin: [] });
  });
  it("reads a table of the transcriber's as the words in its cells", () => {
    const table = "| | PAGE | | PAGE |\n| :--- | :--- | :--- | :--- |\n| Clonmacnoise in 1825, | . 102 | Sculpture on a Column, | . 214 |";
    assert.equal(plain(table), "PAGE PAGE Clonmacnoise in 1825, . 102 Sculpture on a Column, . 214");
  });
  it("is ignored when it is empty", () => assert.equal(reread(words, "EMPTY").used, false));
  it("leaves out the printer's signature at the foot of a sheet", () => {
    const reading = "Les Alsaciens et les Lorrains étaient de bons\nLAVISSE. — France. C. élémentaire. 11\nERNEST LAVISSE.";
    assert.equal(
      withoutFurniture(reading, /^LAVISSE\.\s*[—-]?\s*France/),
      "Les Alsaciens et les Lorrains étaient de bons\nERNEST LAVISSE.",
    );
    assert.equal(withoutFurniture(reading, null), reading);
  });
  it("leaves out the margin notes a transcriber reads between the lines", () => {
    const body = line(0, "Wellington with 69,000 British, Hanovenans and Brunswickers had to bear, for seven hours".split(" "));
    const margin = line(1, "Waterloo, June 18, 1815.".split(" "));
    const reading = "Wellington with 69,000 British, Hanoverians Waterloo, and Brunswickers had to bear, June 18, for seven 1815. hours";
    assert.equal(
      textOf(reread(body, reading, margin).words),
      "Wellington with 69,000 British, Hanoverians and Brunswickers had to bear, for seven hours",
    );
    assert.match(textOf(reread(body, reading).words), /Hanoverians Waterloo,/);
  });
  it("leaves out a margin note the scanner garbled, by its place at the end of the line", () => {
    const body = [
      ...line(0, "escaped from Elba, landed in France, and called on the".split(" ")),
      ...line(1, "French people to follow him more. Nearly all".split(" ")),
    ];
    const margin = line(0, "J^T}™' 1^15.".split(" "), 900);
    const reading =
      "escaped from Elba, landed in France, and called on the Waterloo,\nFrench people to follow him once more. Nearly all 1815.";
    assert.equal(
      textOf(reread(body, reading, margin).words),
      "escaped from Elba, landed in France, and called on the French people to follow him once more. Nearly all",
    );
  });
});

describe("the librarian's two searches", () => {
  const store = () => {
    const kept = new Map();
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  };
  it("allows two in a row and refuses the third", () => {
    const tab = store();
    assert.deepEqual(
      [0, 1000, 2000, 3000].map((now) => allowSearch(tab, 1e6 + now)),
      [true, true, false, false],
    );
  });
  it("starts again for a question asked later", () => {
    const tab = store();
    [0, 1, 2].forEach((now) => allowSearch(tab, 1e6 + now));
    assert.equal(allowSearch(tab, 1e6 + 2 + PAUSE_MS - 1), false);
    assert.equal(allowSearch(tab, 1e6 + 2 + PAUSE_MS * 2), true);
  });
  it("never blocks when the browser refuses storage", () => {
    assert.equal(allowSearch(null, 1), true);
    const broken = {
      getItem: () => "{",
      setItem: () => {
        throw new Error("full");
      },
    };
    assert.equal(allowSearch(broken, 1), true);
  });
});

describe("the librarian's search tool", () => {
  const book = {
    index: new BookIndex([
      { ref: "fr:155:2", page: "155", text: "Les Anglais allaient être battus; mais voici qu'on entend une fusillade et une canonnade." },
      { ref: "fr:120:1", page: "120", text: "La France perdit beaucoup de sa puissance dans cette guerre." },
    ]),
    about: { country: "France", year: 1913, title: "Histoire de France", languageName: "French" },
  };
  const tab = () => {
    const kept = new Map();
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  };

  it("returns the passages with their ref and printed page, and asks for the answer", () => {
    const result = findPassages(book, { words: "Anglais battus", attempt: 1 }, tab(), 1e6);
    assert.equal(result.ok, true);
    assert.deepEqual(
      result.passages.map(({ ref, page }) => [ref, page]),
      [["fr:155:2", "155"]],
    );
    assert.equal(result.book.language, "French");
    assert.match(result.next, /write your answer/);
  });

  it("asks for a second search in the book's own language when the first finds nothing", () => {
    const result = findPassages(book, { words: "English beaten", attempt: 1 }, tab(), 1e6);
    assert.deepEqual(result.passages, []);
    assert.match(result.next, /printed in French\. Search once more, as attempt 2/);
  });

  it("asks for NOTHING FOUND after a second search that finds nothing", () => {
    const result = findPassages(book, { words: "submarine", attempt: 2 }, tab(), 1e6);
    assert.match(result.next, /NOTHING FOUND/);
  });

  it("refuses a third search for the same question", () => {
    const store = tab();
    findPassages(book, { words: "Anglais", attempt: 1 }, store, 1e6);
    findPassages(book, { words: "France", attempt: 2 }, store, 1e6 + 1000);
    const third = findPassages(book, { words: "guerre", attempt: 2 }, store, 1e6 + 2000);
    assert.equal(third.ok, false);
    assert.match(third.reason, /used both searches/);
  });
});
