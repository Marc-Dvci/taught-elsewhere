// Cut the pages of a book into the short passages that agents search, cite and compare.

import { joinLines, tidy, unspeckle, words as wordsOf } from "./text.mjs";

const LONGEST = 130;
const SHORTEST = 9;

/**
 * @typedef {{from: number, to: number, text: string}} Reading
 * A run of words on the page that a person has checked against the scan, with the right text.
 */

/**
 * The text of a run of words. Where a person has checked the page, their reading replaces
 * the scanner's.
 *
 * @param {{t: string, l: number}[]} words
 * @param {Reading[]} readings
 * @param {number} [offset] index of the first word on the page
 * @returns {string}
 */
export function textOf(words, readings = [], offset = 0) {
  const pieces = [];
  let line = null;
  let current = [];
  const flush = () => {
    if (current.length) pieces.push(current.join(" "));
    current = [];
  };
  for (let i = 0; i < words.length; i += 1) {
    const reading = readings.find((entry) => entry.from === i + offset);
    if (reading) {
      flush();
      pieces.push(reading.text);
      i = reading.to - offset;
      line = null;
      continue;
    }
    if (words[i].l !== line) flush();
    line = words[i].l;
    current.push(words[i].t);
  }
  flush();
  return unspeckle(joinLines(pieces));
}

/**
 * How many words the running head takes at the top of a page: a short first line that carries
 * the page number. It repeats the chapter's title and belongs to no sentence.
 *
 * @param {{t: string, l: number}[]} words
 * @param {Reading[]} readings
 * @returns {number}
 */
export function runningHead(words, readings = []) {
  const line = words.filter((word) => word.l === words[0]?.l);
  const isNumber = (word) => /^[[(]?\d{1,3}[\])]?[.,]?$/.test(word?.t ?? "");
  const head = line.length <= 11 && (isNumber(line[0]) || isNumber(line[line.length - 1])) ? line.length : 0;
  return readings.some((entry) => entry.from < head) ? 0 : head;
}

/**
 * @param {string} book
 * @param {{leaf: number, words: {t: string, b: number[], l: number, p: number}[]}} page body words only
 * @param {Reading[]} [readings]
 * @returns {{ref: string, leaf: number, from: number, to: number, text: string, checked: boolean, head: string}[]} head: the running title of the page, for the search only
 */
export function passagesOf(book, page, readings = []) {
  const groups = [];
  const head = runningHead(page.words, readings);
  page.words.forEach((word, i) => {
    if (i < head && page.words.length > head) return;
    const held = readings.some((entry) => i > entry.from && i <= entry.to);
    const last = groups[groups.length - 1];
    if (!last || (word.p !== last.p && !held)) groups.push({ p: word.p, from: i, to: i });
    else {
      last.to = i;
      last.p = word.p;
    }
  });
  const merged = [];
  for (const group of groups) {
    const last = merged[merged.length - 1];
    if (last && group.to - group.from + 1 < SHORTEST) last.to = group.to;
    else if (last && last.to - last.from + 1 < SHORTEST) last.to = group.to;
    else merged.push({ from: group.from, to: group.to });
  }
  const title = page.words
    .slice(0, head)
    .map((word) => word.t)
    .filter((text) => /\p{L}{3}/u.test(text))
    .join(" ");
  const parts = merged.flatMap((group) => split(page.words, group, readings));
  return parts.map(({ from, to }, n) => ({
    ref: `${book}:${page.leaf}:${n + 1}`,
    leaf: page.leaf,
    from,
    to,
    text: textOf(page.words.slice(from, to + 1), readings, from),
    checked: readings.some((entry) => entry.from >= from && entry.to <= to),
    head: title,
  }));
}

/**
 * Split a long paragraph at the ends of sentences.
 *
 * @param {{t: string}[]} words
 * @param {{from: number, to: number}} group
 * @param {Reading[]} readings
 * @returns {{from: number, to: number}[]}
 */
function split(words, { from, to }, readings) {
  const out = [];
  let start = from;
  for (let i = from; i <= to; i += 1) {
    const inside = readings.some((entry) => i >= entry.from && i < entry.to);
    const ends =
      /[.!?]["'\u201c\u201d\u2019\u00bb)]*$/.test(words[i].t) && !/^(\p{Lu}|[ivxlc]+|\d+|Mr|Mrs|Dr|St|Sir|Gen)\.$/iu.test(words[i].t);
    if (!inside && ends && i - start + 1 >= LONGEST * 0.6 && to - i >= SHORTEST * 2) {
      out.push({ from: start, to: i });
      start = i + 1;
    }
  }
  out.push({ from: start, to });
  return out;
}

/**
 * The page number printed at the head or foot of a page, when the scanner read one.
 *
 * @param {{t: string, l: number}[]} words
 * @returns {string}
 */
export function printedNumber(words) {
  if (!words.length) return "";
  const lines = [...new Set(words.map((word) => word.l))];
  for (const wanted of [lines[0], lines[1], lines[lines.length - 1]]) {
    const line = words.filter((word) => word.l === wanted);
    for (const word of [line[0], line[line.length - 1]]) {
      const text = word ? tidy(word.t).replace(/[[\](){}.,]/g, "") : "";
      if (/^\d{1,3}$/.test(text)) return text;
    }
  }
  return "";
}

/**
 * How many words a stretch of the book holds, from one place to another.
 *
 * @param {{leaf: number, words: {t: string}[]}[]} pages
 * @param {{leaf: number, at: number}} start
 * @param {{leaf: number, at: number}} end
 * @returns {number}
 */
export function countWords(pages, start, end) {
  let total = 0;
  for (const page of pages) {
    if (page.leaf < start.leaf || page.leaf > end.leaf) continue;
    const from = page.leaf === start.leaf ? start.at : 0;
    const to = page.leaf === end.leaf ? end.at : page.words.length - 1;
    for (let i = from; i <= to; i += 1) if (wordsOf(page.words[i].t).length) total += 1;
  }
  return total;
}
