// The rule every quotation passes before the page shows it: its words appear, in order and
// without a gap, in the text of the page it cites.

import { fold, tidy, words } from "./text.mjs";

export const MIN_QUOTE_WORDS = 3;

/**
 * Check a quotation against the text it claims to come from. Case, accents, punctuation and
 * line breaks may differ. Words may not.
 *
 * @param {string} quote
 * @param {string} source
 * @returns {{ok: boolean, reason?: string}}
 */
export function checkQuote(quote, source) {
  const wanted = words(quote);
  if (wanted.length < MIN_QUOTE_WORDS) {
    return { ok: false, reason: `A quotation needs at least ${MIN_QUOTE_WORDS} words.` };
  }
  if (/\.\.\.|\u2026/.test(quote.trim().replace(/^(\.\.\.|\u2026)|(\.\.\.|\u2026)$/g, ""))) {
    return { ok: false, reason: "A quotation must be one unbroken run of words, with nothing left out in the middle." };
  }
  if (` ${fold(source)} `.includes(` ${wanted.join(" ")} `)) return { ok: true };
  return { ok: false, reason: `These words are not on the page: "${firstDifference(wanted, words(source))}".` };
}

/**
 * The first few words of a quotation that the source stops matching, for a useful refusal.
 *
 * @param {string[]} wanted
 * @param {string[]} source
 * @returns {string}
 */
function firstDifference(wanted, source) {
  let best = 0;
  for (let start = 0; start < source.length; start += 1) {
    let n = 0;
    while (n < wanted.length && source[start + n] === wanted[n]) n += 1;
    if (n > best) best = n;
  }
  return wanted.slice(best, best + 6).join(" ");
}

/**
 * Edit distance between two short words, stopped as soon as it passes a limit.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function distance(a, b) {
  if (a === b) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * Find where a checked quotation sits on the scanned page, so it can be highlighted. The
 * scanner's own reading of the page may contain slips, so words are matched loosely here.
 * This only places the highlight. It never decides whether a quotation is accepted.
 *
 * @param {string} quote
 * @param {{t: string, b: number[], l?: number}[]} pageWords words in reading order, each with its box
 * @returns {{from: number, to: number, score: number} | null}
 */
export function locate(quote, pageWords) {
  const squeeze = (text) => fold(text).replace(/ /g, "");
  const list = tidy(quote).split(" ").map(squeeze).filter(Boolean);
  const wanted = list.join("");
  if (!wanted) return null;
  const pieces = pageWords.map((word) => squeeze(word.t));
  const alike = (piece, word) => !!piece && !!word && distance(piece.slice(0, 4), word.slice(0, 4)) <= 1;
  let best = null;
  for (let from = 0; from < pieces.length; from += 1) {
    if (!pieces[from]) continue;
    // Start where the first word fits, or the second when the scanner spoiled the first.
    if (!alike(pieces[from], list[0]) && !alike(pieces[from + 1], list[1])) continue;
    let run = "";
    for (let to = from; to < pieces.length && run.length < wanted.length * 1.15 + 12; to += 1) {
      run += pieces[to];
      if (run.length < wanted.length * 0.85) continue;
      const score = 1 - distance(run, wanted) / Math.max(run.length, wanted.length);
      if (!best || score > best.score) best = { from, to, score };
    }
  }
  return best && best.score >= 0.75 ? best : null;
}

/**
 * The words of a run that belong to the quotation. A margin note printed beside the text can
 * fall inside the run in reading order, and it must not be highlighted.
 *
 * @param {string} quote
 * @param {any[]} run
 * @returns {any[]}
 */
export function belonging(quote, run) {
  const wanted = fold(quote).replace(/ /g, "");
  const pieces = run.map((word) => fold(word.t).replace(/ /g, ""));
  const fits = (piece, at) => {
    const there = wanted.slice(at, at + piece.length);
    return there.length > 0 && distance(piece, there) <= Math.floor(piece.length * 0.34);
  };
  const kept = [];
  let at = 0;
  pieces.forEach((piece, i) => {
    if (!piece) return;
    const next = pieces[i + 1] ?? "";
    const spoiled = next.length > 2 && fits(next, at + piece.length) && !fits(next, at);
    if (fits(piece, at) || spoiled) {
      kept.push(run[i]);
      at += piece.length;
    }
  });
  return kept.length >= run.length * 0.5 ? kept : run;
}

/**
 * Highlight strips, one per printed line, as [left, top, right, bottom] in thousandths.
 *
 * The scanner files a hyphenated word under its first half. So a line that the quotation runs
 * into starts at the edge of the text, not after the missing half.
 *
 * @param {{b: number[], l: number}[]} run
 * @param {{b: number[], l: number}[]} [page] every word of the page body
 * @returns {number[][]}
 */
export function strips(run, page = []) {
  const lines = new Map();
  for (const { b, l } of run) {
    if (b[2] <= b[0]) continue;
    const strip = lines.get(l);
    if (!strip) lines.set(l, [...b]);
    else {
      strip[0] = Math.min(strip[0], b[0]);
      strip[1] = Math.min(strip[1], b[1]);
      strip[2] = Math.max(strip[2], b[2]);
      strip[3] = Math.max(strip[3], b[3]);
    }
  }
  const keys = [...lines.keys()];
  const starts = new Map();
  for (const { b, l } of page) starts.set(l, Math.min(starts.get(l) ?? 1000, b[0]));
  const edges = [...starts.values()].sort((a, b) => a - b);
  const edge = edges.length > 7 ? edges[Math.floor(edges.length * 0.3)] : null;
  keys.forEach((key, i) => {
    const strip = lines.get(key);
    if (i > 0 && edge !== null && strip[0] > edge && strip[0] - edge < 130 && starts.get(key) === strip[0]) strip[0] = edge;
    const after = page.find((word) => word.l === key && word.b[0] >= strip[2] - 1 && !run.includes(word));
    if (after && after.b[0] - strip[2] < 2) strip[2] -= 8;
  });
  return [...lines.values()];
}
