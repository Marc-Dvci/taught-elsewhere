// The evaluation, scored again on the recorded answers: no model and no network.

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { before, describe, it } from "node:test";
import { loadLibrary } from "../../scripts/library.mjs";
import { score } from "../../eval/librarian.mjs";

const EVAL = new URL("../../eval/", import.meta.url);
let questions;
let library;
let known;
let recorded;

before(async () => {
  ({ questions } = JSON.parse(await readFile(new URL("questions.json", EVAL), "utf8")));
  library = await loadLibrary();
  known = new Set([...library.passages.values()].flat().map((passage) => passage.ref));
  const files = (await readdir(new URL("results/", EVAL))).filter((name) => name.endsWith(".json"));
  recorded = await Promise.all(files.map(async (name) => JSON.parse(await readFile(new URL(`results/${name}`, EVAL), "utf8"))));
});

describe("the labelled questions", () => {
  it("ask 36 questions of the nine books, 9 of them about something the book never mentions", () => {
    assert.equal(questions.length, 36);
    assert.equal(new Set(questions.map((question) => question.book)).size, 9);
    assert.equal(questions.filter((question) => !question.leaves.length).length, 9);
  });

  it("name only pages that exist in their book", () => {
    for (const { id, book, leaves } of questions) {
      const pages = new Set(library.pages.get(book).map((page) => page.leaf));
      for (const leaf of leaves) assert.ok(pages.has(leaf), `${id}: leaf ${leaf}`);
    }
  });
});

describe("the recorded answers of six models", () => {
  it("cover the six models, each with an answer to every question", () => {
    assert.deepEqual(recorded.map((run) => run.model).sort(), [
      "deepseek-v4.1-flash",
      "glm-5.4",
      "kimi-k3",
      "qwen3.8-27b",
      "qwen3.8-flash",
      "qwen4-35b-a3b",
    ]);
    for (const run of recorded) assert.deepEqual(Object.keys(run.answers).sort(), questions.map((question) => question.id).sort());
  });

  it("cite a page that answers for 27 of 27 questions with five models, and 25 of 27 with the sixth", () => {
    const found = Object.fromEntries(recorded.map((run) => [run.model, score(questions, run.answers, known).found]));
    assert.deepEqual(found, {
      "deepseek-v4.1-flash": 25,
      "glm-5.4": 27,
      "kimi-k3": 27,
      "qwen3.8-27b": 27,
      "qwen3.8-flash": 27,
      "qwen4-35b-a3b": 27,
    });
  });

  it("stay silent on 9 of 9 questions the book cannot answer, with every model", () => {
    for (const run of recorded) assert.equal(score(questions, run.answers, known).silent, 9, run.model);
  });

  it("make up none of their 407 references", () => {
    const totals = recorded.map((run) => score(questions, run.answers, known));
    assert.equal(
      totals.reduce((sum, total) => sum + total.refs, 0),
      407,
    );
    assert.equal(
      totals.reduce((sum, total) => sum + total.invented, 0),
      0,
    );
  });
});

describe("the score", () => {
  const asked = [
    { id: "a", leaves: [12, 13] },
    { id: "b", leaves: [] },
  ];
  const real = new Set(["fr:12:1", "fr:40:2"]);

  it("counts a question as found when one cited ref is on a labelled page", () => {
    const result = score(
      asked,
      { a: { answer: "See fr:40:2 and fr:12:1.", seconds: 3 }, b: { answer: "NOTHING FOUND", seconds: 1 } },
      real,
    );
    assert.equal(result.found, 1);
    assert.equal(result.silent, 1);
    assert.deepEqual(result.misses, []);
  });

  it("counts a ref that is not in the book as made up, and a cited page off the label as a miss", () => {
    const result = score(asked, { a: { answer: "fr:40:2 and fr:99:9", seconds: 3 }, b: { answer: "fr:12:1", seconds: 2 } }, real);
    assert.equal(result.found, 0);
    assert.equal(result.invented, 1);
    assert.equal(result.silent, 0);
    assert.deepEqual(result.misses, ["a", "b"]);
  });

  it("counts a missing answer, and reports the median time", () => {
    const result = score(asked, { b: { answer: "The book does not mention it.", seconds: 5 } }, real);
    assert.equal(result.unanswered, 1);
    assert.equal(result.silent, 1);
    assert.equal(result.seconds, 5);
  });
});
