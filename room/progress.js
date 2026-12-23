// The runtime names its tools in the line that shows progress. A visitor reads what happens instead.

/** @type {[RegExp, string][]} */
const LINES = [
  [/^Website Find Passages\b/, "Searching the book\u2026"],
  [/^Website Lay Passages\b/, "Laying the pages on the desk\u2026"],
  [/^Website Get Desk\b/, "Reading the pages on the desk\u2026"],
  [/^Website Write Comparison\b/, "Checking every quotation on its page\u2026"],
  [/^Website\b.*\bSheet\b/, "Working on the class sheet\u2026"],
  [/^Website\b/, "Working on the desk\u2026"],
  [/^Librarian\b/, "The librarian is reading\u2026"],
  [/^Comparer\b/, "Comparing the books\u2026"],
  [/^Sheet Writer\b/, "Writing the class sheet\u2026"],
  [/^Front Desk\b/, "The front desk is reading what came back\u2026"],
];

/**
 * @param {string} line what the runtime says
 * @returns {string} the same moment in plain words
 */
export function progress(line) {
  const who = line.replace(/^(Running|Asking) /, "");
  for (const [form, words] of LINES) if (form.test(who)) return words;
  return line
    .replace(/^.+ finished; .*$/, "Reading the answers\u2026")
    .replace(/^(.+) could not complete; .*$/, "$1 did not answer. Going on with the others\u2026");
}

/**
 * Keep the runtime's progress line in plain words, in the conversation given.
 *
 * @param {Element | null} log
 */
export function keepPlain(log) {
  if (!log) return;
  const read = () => {
    for (const line of log.querySelectorAll(".ns-turn-status-text")) {
      const words = progress(line.textContent ?? "");
      if (words !== line.textContent) line.textContent = words;
    }
  };
  new MutationObserver(read).observe(log, { childList: true, subtree: true, characterData: true });
}
