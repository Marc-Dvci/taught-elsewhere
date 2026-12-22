// Text helpers shared by the sites, the kit and the tests. No dependencies.

/**
 * Join the printed lines of a paragraph into running text. A hyphen at the end of a line is
 * dropped when the word continues in lower case on the next line.
 *
 * @param {string[]} lines
 * @returns {string}
 */
export function joinLines(lines) {
  let out = "";
  for (const raw of lines) {
    const line = tidy(raw);
    if (!line) continue;
    if (!out) out = line;
    else if (/\p{L}[-\u00ac\u2e17\u2010\u2014]$/u.test(out) && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line;
    else out += ` ${line}`;
  }
  return out;
}

/**
 * Normalise characters that only the printer or the scanner chose: long s, ligatures,
 * Fraktur double hyphens and repeated spaces.
 *
 * @param {string} text
 * @returns {string}
 */
export function tidy(text) {
  return String(text ?? "")
    .replace(/\u017f/g, "s")
    .replace(/\ufb01/g, "fi")
    .replace(/\ufb02/g, "fl")
    .replace(/\u2e17/g, "-")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Take out what the scanner read into specks of dust: marks that stand alone. Commas and
 * full stops that it set apart go back to their word.
 *
 * @param {string} text
 * @returns {string}
 */
export function unspeckle(text) {
  return tidy(text)
    .replace(/(^|\s)[*\u25a0\u25a1\u2022\u00b7~^_|\\/<>=+'\u2018\u2019`\u00b0\u00a6-]+(?=\s|$)/g, "$1")
    .replace(/(?:(^|\s)[.,](?=\s+[.,](\s|$)))+/g, "$1")
    .replace(/(\p{L})\s+([,.])(?=\s|$)/gu, "$1$2")
    .replace(/^[\s.,;:!?]+/, "")
    .replace(/([.!?])(\s+[.,;:])+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fold a text for comparison: no case, no accents, no punctuation, single spaces.
 *
 * @param {string} text
 * @returns {string}
 */
export function fold(text) {
  return tidy(text)
    .replace(/\u00df/g, "ss")
    .replace(/\u00e6/gi, "ae")
    .replace(/\u0153/gi, "oe")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * The words of a text, folded.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function words(text) {
  const folded = fold(text);
  return folded ? folded.split(" ") : [];
}

/**
 * Cut a text at a word boundary.
 *
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function clip(text, max) {
  const clean = tidy(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}\u2026`;
}

/**
 * Old printers left a space before some punctuation. French still does. For reading in any
 * other language the space goes away; the words stay as printed.
 *
 * @param {string} text
 * @param {string} language
 * @returns {string}
 */
export function typeset(text, language) {
  return language === "fr" ? text : text.replace(/(?<=[\p{L}\d'"\u2019\u201d)]) (?=[;:!?](\s|["'\u2019\u201d)]|$))/gu, "");
}

/**
 * A piece of a longer text, with an ellipsis where it starts or stops inside a sentence.
 *
 * @param {string} text
 * @returns {string}
 */
export function excerpt(text) {
  const clean = tidy(text);
  const start = /^["'\u00ab\u201c(]*\p{Ll}/u.test(clean) ? "\u2026 " : "";
  const end = !clean || /[.!?\u2026:]["'\u00bb\u201d\u2019)]*$/.test(clean) ? "" : " \u2026";
  return `${start}${clean}${end}`;
}

/**
 * Join a line whose last words begin another line, when they share at least four words.
 *
 * @param {string} a
 * @param {string} b
 * @returns {string | null}
 */
function overlap(a, b) {
  const [first, second] = [a.split(" "), b.split(" ")];
  for (let shared = Math.min(first.length, second.length) - 1; shared >= 4; shared -= 1) {
    if (fold(first.slice(-shared).join(" ")) === fold(second.slice(0, shared).join(" ")))
      return [...first, ...second.slice(shared)].join(" ");
  }
  return null;
}

/**
 * The lines quoted from one passage, each once: a line that stands inside another is left out,
 * and two lines that overlap become one.
 *
 * @param {string[]} lines
 * @returns {string[]}
 */
export function mergeQuotes(lines) {
  const out = [];
  for (const line of lines.map(tidy).filter(Boolean)) {
    const at = out.findIndex(
      (kept) => fold(kept).includes(fold(line)) || fold(line).includes(fold(kept)) || overlap(kept, line) || overlap(line, kept),
    );
    if (at < 0) out.push(line);
    else if (fold(line).includes(fold(out[at]))) out[at] = line;
    else if (!fold(out[at]).includes(fold(line))) out[at] = overlap(out[at], line) ?? overlap(line, out[at]) ?? out[at];
  }
  return out;
}
