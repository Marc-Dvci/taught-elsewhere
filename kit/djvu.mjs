// Read the word layer the Internet Archive publishes with every scanned book (*_djvu.xml).

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * @param {string} text
 * @returns {string}
 */
function decode(text) {
  return text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name] ?? whole;
  });
}

/**
 * @typedef {{t: string, b: number[], l: number, p: number}} Word
 * One printed word: its text, its box in thousandths of the page (left, top, right, bottom),
 * and the line and paragraph the scanner put it in.
 *
 * @typedef {{leaf: number, ratio: number, words: Word[]}} Page
 */

/**
 * @param {string} xml
 * @returns {Page[]}
 */
export function parseDjvu(xml) {
  const pages = [];
  const objects = xml.split(/<OBJECT /).slice(1);
  objects.forEach((chunk, index) => {
    const width = Number(/ width="(\d+)"/.exec(chunk)?.[1]);
    const height = Number(/ height="(\d+)"/.exec(chunk)?.[1]);
    const named = /name="PAGE" value="[^"]*_(\d+)\.djvu"/i.exec(chunk);
    const words = [];
    let paragraph = -1;
    let line = -1;
    for (const tag of chunk.matchAll(/<(PARAGRAPH|LINE)\b|<WORD coords="([^"]+)"[^>]*>([^<]*)/g)) {
      if (tag[1] === "PARAGRAPH") paragraph += 1;
      else if (tag[1] === "LINE") line += 1;
      else {
        const text = decode(tag[3]).trim();
        if (!text) continue;
        const [a, b, c, d] = tag[2].split(",").map(Number);
        const [left, right] = [Math.min(a, c), Math.max(a, c)];
        // The scanner sometimes files two words as one. Each gets its share of the box.
        let at = 0;
        for (const part of text.split(/\s+/)) {
          const start = left + ((right - left) * at) / text.length;
          at += part.length;
          const end = left + ((right - left) * at) / text.length;
          at += 1;
          words.push({
            t: part,
            b: [
              Math.round((start / width) * 1000),
              Math.round((Math.min(b, d) / height) * 1000),
              Math.round((end / width) * 1000),
              Math.round((Math.max(b, d) / height) * 1000),
            ],
            l: line,
            p: paragraph,
          });
        }
      }
    }
    pages.push({ leaf: named ? Number(named[1]) : index, ratio: Math.round((height / width) * 1000) / 1000, words });
  });
  return pages;
}

// Pages lie slightly askew under the camera, so an edge may wander by this much (thousandths).
const SKEW = 12;

/**
 * Tell the body of a page from the notes printed in its margins. A margin column is a strip at
 * the edge of the page that no word of the body reaches into and whose notes line up. Verse
 * and text that runs around a picture have ragged edges, so they stay in the body.
 *
 * @param {Word[]} words
 * @returns {{body: Word[], margin: Word[]}}
 */
export function splitMargin(words) {
  const lines = new Set(words.map((word) => word.l)).size;
  // A page read again without word positions has no edges to measure: all of it is text.
  if (lines < 12 || !words.some((word) => word.b[2] > 0)) return { body: words, margin: [] };
  const [left, right] = bodyEdges(words);
  if (right - left < 350) return { body: words, margin: [] };
  const low = marginCut(words, left, -1);
  const high = marginCut(words, right, 1);
  const inside = ({ b }) => (low === null || b[2] > low + SKEW) && (high === null || b[0] < high - SKEW);
  return { body: words.filter(inside), margin: words.filter((word) => !inside(word)) };
}

/**
 * The widest stretch of the page that many lines cross.
 *
 * @param {Word[]} words
 * @returns {[number, number]}
 */
function bodyEdges(words) {
  const crossing = new Array(200).fill(0);
  const seen = new Set();
  for (const { b, l } of words) {
    for (let bin = Math.floor(b[0] / 5); bin < Math.min(200, Math.ceil(b[2] / 5)); bin += 1) {
      const key = l * 200 + bin;
      if (!seen.has(key)) {
        seen.add(key);
        crossing[bin] += 1;
      }
    }
  }
  const enough = [...crossing].sort((x, y) => y - x)[20] * 0.45;
  let best = [0, 0];
  let start = -1;
  for (let bin = 0; bin <= 200; bin += 1) {
    if (bin < 200 && crossing[bin] >= enough) {
      if (start < 0) start = bin;
    } else if (start >= 0) {
      if (bin - start > best[1] - best[0]) best = [start, bin];
      start = -1;
    }
  }
  return [best[0] * 5, best[1] * 5];
}

/**
 * Where a margin column begins, or null when the page has none on that side.
 *
 * @param {Word[]} words
 * @param {number} edge edge of the body on that side
 * @param {1 | -1} side 1 for the right margin, -1 for the left
 * @returns {number | null}
 */
function marginCut(words, edge, side) {
  let best = null;
  for (let step = 0; step <= 30; step += 1) {
    for (const cut of step ? [edge + step * 2, edge - step * 2] : [edge]) {
      const crossed = words.filter(({ b }) => b[0] < cut - SKEW && b[2] > cut + SKEW).length;
      if (!best || crossed < best.crossed) best = { cut, crossed };
    }
  }
  if (!best || best.crossed > 1) return null;
  const { cut } = best;
  const outer = words.filter(({ b }) => (side > 0 ? b[0] >= cut - SKEW : b[2] <= cut + SKEW));
  const firsts = new Map();
  for (const word of outer) {
    const seen = firsts.get(word.l);
    if (!seen || word.b[0] < seen.b[0]) firsts.set(word.l, word);
  }
  const starts = [...firsts.values()].map((word) => word.b[0]).sort((x, y) => x - y);
  if (starts.length < 2) return null;
  const middle = starts[Math.floor(starts.length / 2)];
  const aligned = starts.filter((x) => Math.abs(x - middle) <= 25).length;
  return aligned >= starts.length * 0.6 ? cut : null;
}

/**
 * Pack pages for storage: one flat array per page keeps a whole book near one megabyte.
 *
 * @param {Page[]} pages
 */
export function pack(pages) {
  return pages.map(({ leaf, ratio, words }) => ({
    leaf,
    ratio,
    words: words.map(({ t, b, l, p }) => [t, ...b, l, p]),
  }));
}

/**
 * @param {{leaf: number, ratio: number, words: any[][]}[]} packed
 * @returns {Page[]}
 */
export function unpack(packed) {
  return packed.map(({ leaf, ratio, words }) => ({
    leaf,
    ratio,
    words: words.map(([t, x0, y0, x1, y1, l, p]) => ({ t, b: [x0, y0, x1, y1], l, p })),
  }));
}
