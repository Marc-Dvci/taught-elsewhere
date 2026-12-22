// Put a better reading of a page onto the word positions of the scanner's own text layer.
//
// Some old text layers are full of slips. A second reading of the same page (by a person, or
// by a model that sees the image) has the right words but no positions. This aligns the two:
// every word of the new reading takes the place of the scanner's words it matches. A word the
// scanner missed, such as a caption it never read, stands beside the word before it. A page
// whose new reading strays too far from the scanner's is left as it was.

import { fold, tidy } from "../core/text.mjs";
import { distance } from "../core/quote.mjs";

/** A new reading must agree with the scanner's on at least this share of the page. */
export const AGREEMENT = 0.85;

/**
 * Take off what a transcriber adds to the printed words: marks for bold and italics, headings,
 * table rules, and the small raised numbers that point to footnotes.
 *
 * @param {string} reading
 */
export function plain(reading) {
  return tidy(
    reading
      .replace(/^\s*#{1,6}\s+/gm, "")
      .replace(/^[\s|:-]*-{3,}[\s|:-]*$/gm, "")
      .replace(/\s*\|\s*/g, " ")
      .replace(/[*`]+/g, "")
      .replace(/(^|\s)_+|_+(?=\s|[.,;:!?]|$)/g, "$1")
      .replace(/(?<=[\p{L}.,;:!?\u00bb)])[\u00b9\u00b2\u00b3\u2070-\u2079]+/gu, ""),
  );
}

const squeeze = (text) => fold(text).replace(/ /g, "");

/**
 * Take out the lines of a reading that are the printer's, not the book's: a signature mark at
 * the foot of a sheet, such as "LAVISSE. — France. C. élémentaire. 3".
 *
 * @param {string} reading
 * @param {RegExp | null} furniture
 */
export function withoutFurniture(reading, furniture) {
  if (!furniture) return reading;
  return reading
    .split("\n")
    .filter((line) => !furniture.test(line.trim()))
    .join("\n");
}

/**
 * How well two words match, from 0 to 1.
 *
 * @param {string} a
 * @param {string} b
 */
function likeness(a, b) {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  if (!longest) return 0.4;
  if (Math.abs(a.length - b.length) > longest * 0.6) return 0;
  return Math.max(0, 1 - distance(a, b) / longest);
}

/** Below this agreement the scanner saw no text at all, as on a page photographed askew. */
export const UNREAD = 0.5;

/** The place of a word nobody has measured. Such words are searched and shown, never highlighted. */
export const NOWHERE = [0, 0, 0, 0];

/**
 * The words of a page whose own text layer is useless: the lines of the new reading, in order.
 *
 * @param {string} reading
 * @returns {{t: string, b: number[], l: number, p: number}[]}
 */
export function layOut(reading) {
  const lines = reading.split("\n").map(plain).filter(Boolean);
  const usual = lines.map((line) => line.length).sort((a, b) => a - b)[Math.floor(lines.length / 2)] ?? 0;
  let p = 0;
  return lines.flatMap((line, l) => {
    const words = line.split(" ").map((t) => ({ t, b: [...NOWHERE], l, p }));
    if (/[.!?]["\u201d\u00bb]?$/.test(line) && line.length < usual * 0.8) p += 1;
    return words;
  });
}

/**
 * @param {{t: string, b: number[], l: number, p: number}[]} words the scanner's words, in reading order
 * @param {string} reading the new text of the page
 * @param {{t: string, b: number[]}[]} [margin] the notes printed in the page's margin. A transcriber
 *   reads them into the lines of the text, at the end of a line for a note on the right and at its
 *   start for a note on the left. A new word that has no place among the text's words is left out
 *   when it stands on the margin's side of its line, or matches a margin word.
 * @returns {{words: {t: string, b: number[], l: number, p: number}[], agreement: number, used: boolean}}
 */
export function reread(words, reading, margin = []) {
  const lines = reading.split("\n").map((line) => plain(line).split(" ").filter(Boolean));
  const fresh = lines.flat();
  const lineOf = lines.flatMap((line, l) => line.map(() => l));
  if (!fresh.length || !words.length || fresh[0] === "EMPTY") return { words, agreement: 0, used: false };
  const old = words.map((word) => squeeze(word.t));
  const next = fresh.map(squeeze);
  const [n, m] = [old.length, next.length];
  // Global alignment of the two word lists. A gap costs a little, a bad match costs more.
  const GAP = -0.35;
  const score = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  const from = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i += 1) [score[i][0], from[i][0]] = [i * GAP, 1];
  for (let j = 1; j <= m; j += 1) [score[0][j], from[0][j]] = [j * GAP, 2];
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const like = likeness(old[i - 1], next[j - 1]);
      const match = score[i - 1][j - 1] + (like >= 0.45 ? like : -0.9);
      const skipOld = score[i - 1][j] + GAP;
      const skipNew = score[i][j - 1] + GAP;
      if (match >= skipOld && match >= skipNew) [score[i][j], from[i][j]] = [match, 3];
      else if (skipOld >= skipNew) [score[i][j], from[i][j]] = [skipOld, 1];
      else [score[i][j], from[i][j]] = [skipNew, 2];
    }
  }
  /** For each new word, the scanner's word it stands on, or -1. */
  const seat = new Array(m).fill(-1);
  let shared = 0;
  for (let i = n, j = m; i > 0 || j > 0;) {
    const step = from[i][j];
    if (step === 3) {
      if (likeness(old[i - 1], next[j - 1]) >= 0.45) {
        seat[j - 1] = i - 1;
        shared += Math.max(old[i - 1].length, 1);
      }
      i -= 1;
      j -= 1;
    } else if (step === 1) i -= 1;
    else j -= 1;
  }
  const letters = old.reduce((sum, word) => sum + word.length, 0);
  const agreement = shared / Math.max(1, letters);
  if (agreement < AGREEMENT) return { words, agreement, used: false };

  const notes = margin.map((word) => squeeze(word.t)).filter(Boolean);
  const middle = (list) => list.reduce((sum, word) => sum + (word.b[0] + word.b[2]) / 2, 0) / Math.max(1, list.length);
  const right = margin.length > 0 && middle(margin) > middle(words);
  const left = margin.length > 0 && !right;
  /** The first and last new word of each line that found its place among the text's words. */
  const seated = lines.map(() => [Infinity, -Infinity]);
  seat.forEach((at, j) => {
    if (at < 0) return;
    const span = seated[lineOf[j]];
    [span[0], span[1]] = [Math.min(span[0], j), Math.max(span[1], j)];
  });
  const inMargin = (j) => {
    const [first, final] = seated[lineOf[j]];
    if ((right && j > final) || (left && j < first)) return true;
    return notes.some((note) => likeness(note, next[j]) >= 0.75);
  };
  const out = [];
  let last = null;
  fresh.forEach((text, j) => {
    if (seat[j] < 0 && inMargin(j)) return;
    if (seat[j] >= 0) {
      last = { ...words[seat[j]], t: text };
      out.push(last);
    } else if (last) out.push({ ...last, t: text });
    else {
      const first = words[seat.find((entry) => entry >= 0) ?? 0];
      last = { ...first, t: text };
      out.push(last);
    }
  });
  return { words: out, agreement, used: true };
}
