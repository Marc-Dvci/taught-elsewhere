// What lies on the reading room's desk: one event or one question, the passages that answer
// it, a comparison, and the class sheet being prepared. Pure state, no page and no network.

import { checkQuote } from "./quote.mjs";
import { clip, clipSentences, tidy } from "./text.mjs";

export const MAX_PASSAGES = 8;
export const MAX_ROWS = 4;

const refuse = (reason) => ({ ok: false, reason });

export class Desk {
  /**
   * @param {{books: any[], events: any[]}} library
   * @param {() => void} [onChange]
   */
  constructor(library, onChange = () => {}) {
    this.books = new Map(library.books.map((book) => [book.id, book]));
    this.events = new Map(library.events.map((event) => [event.id, event]));
    this.onChange = onChange;
    /** @type {any} */
    this.view = null;
    this.sheet = Desk.emptySheet();
  }

  static emptySheet() {
    return { title: "", intro: "", language: "English", extracts: [], questions: [] };
  }

  /**
   * Lay a prepared event on the desk.
   *
   * @param {string} id
   */
  open(id) {
    const event = this.events.get(id);
    if (!event) return refuse(`There is no prepared event "${id}". The prepared events are: ${[...this.events.keys()].join(", ")}.`);
    this.view = {
      kind: "event",
      id,
      title: event.title,
      question: event.question,
      passages: Object.entries(event.quotes).map(([key, quote]) => ({
        key,
        ref: quote.ref,
        book: quote.book,
        leaf: quote.leaf,
        page: quote.page,
        text: quote.context,
        quote: quote.text,
        translation: quote.en ?? "",
        strips: quote.strips,
      })),
      rows: event.rows.map((row) => ({
        ask: row.ask,
        cells: Object.fromEntries(
          Object.entries(row.cells)
            .filter(([, cell]) => cell)
            .map(([book, [key, says]]) => [
              book,
              { quote: event.quotes[key].text, translation: event.quotes[key].en ?? "", says, ref: event.quotes[key].ref, key },
            ]),
        ),
      })),
    };
    this.onChange();
    return { ok: true, showing: this.snapshot() };
  }

  /**
   * Lay passages that the shelves found, in answer to a question.
   *
   * @param {string} question
   * @param {{ref: string, book: string, leaf: number, page: string, text: string, translation?: string, strips?: number[][]}[]} passages
   */
  lay(question, passages) {
    const title = tidy(question);
    if (!title) return refuse("Give the visitor's question.");
    if (!passages.length) return refuse("No passage to lay on the desk.");
    if (passages.length > MAX_PASSAGES) return refuse(`At most ${MAX_PASSAGES} passages fit on the desk.`);
    const unknown = passages.find((passage) => !this.books.has(passage.book));
    if (unknown) return refuse(`No book on the shelves has the code "${unknown.book}".`);
    const seen = new Set();
    this.view = {
      kind: "question",
      id: "",
      title: "Asked of the books",
      question: title,
      passages: passages
        .filter(({ ref }) => !seen.has(ref) && seen.add(ref))
        .map((passage) => ({ key: passage.ref, quote: "", translation: "", strips: [], ...passage })),
      rows: [],
    };
    this.onChange();
    return { ok: true, showing: this.snapshot() };
  }

  /**
   * Write the comparison. A cell whose quotation is not word for word on its page is left out,
   * and the reason goes back to the agent.
   *
   * @param {{ask: string, cells: {ref: string, quote: string, says: string, translation?: string}[]}[]} rows
   */
  compare(rows) {
    if (!this.view) return refuse("Lay passages on the desk first.");
    const refused = [];
    const untranslated = new Set();
    const kept = [];
    for (const row of rows.slice(0, MAX_ROWS)) {
      const cells = {};
      for (const cell of row.cells) {
        const passage = this.view.passages.find((entry) => entry.ref === cell.ref);
        if (!passage) {
          refused.push({ ref: cell.ref, reason: "This passage is not on the desk." });
          continue;
        }
        const verdict = checkQuote(cell.quote, passage.text);
        if (!verdict.ok) {
          refused.push({ ref: cell.ref, quote: clip(cell.quote, 90), reason: verdict.reason });
          continue;
        }
        if (this.books.get(passage.book).languageName !== "English" && !tidy(cell.translation ?? "")) untranslated.add(cell.ref);
        cells[passage.book] ??= {
          quote: tidy(cell.quote),
          says: clip(cell.says, 110),
          translation: tidy(cell.translation ?? ""),
          ref: cell.ref,
          key: cell.ref,
        };
      }
      if (Object.keys(cells).length) kept.push({ ask: clip(row.ask, 120), cells });
    }
    if (!kept.length)
      return { ok: false, reason: "Nothing was written, because no quotation was found word for word on its page.", refused };
    this.view.rows = kept;
    this.onChange();
    return {
      ok: true,
      rows: kept.length,
      refused,
      ...(untranslated.size
        ? {
            untranslated: [...untranslated],
            next: "Written. The quotations from these refs still need an English translation. Call this action once more with all the questions and the missing translations.",
          }
        : {}),
    };
  }

  /**
   * Put a quotation on the class sheet, or take it off.
   *
   * @param {string} key
   */
  toggleExtract(key) {
    const at = this.sheet.extracts.findIndex((entry) => entry.key === this.extractKey(key));
    if (at >= 0) this.sheet.extracts.splice(at, 1);
    else {
      const passage = this.view?.passages.find((entry) => entry.key === key);
      if (!passage) return refuse("This passage is not on the desk.");
      if (this.sheet.extracts.length >= 6) return refuse("A class sheet holds six extracts.");
      this.sheet.extracts.push({
        key: this.extractKey(key),
        ref: passage.ref,
        book: passage.book,
        page: passage.page,
        text: passage.quote || clipSentences(passage.text, 420),
        translation: passage.translation,
      });
    }
    this.sheet.title ||= this.view.question;
    this.onChange();
    return { ok: true, extracts: this.sheet.extracts.length };
  }

  /** @param {string} key */
  extractKey(key) {
    return `${this.view?.id || "q"}/${key}`;
  }

  /** @param {string} key */
  onSheet(key) {
    return this.sheet.extracts.some((entry) => entry.key === this.extractKey(key));
  }

  /** The passages a new class sheet takes from the desk: one per book. */
  leads() {
    const event = this.events.get(this.view?.id);
    return event ? event.books.map((book) => event.lead[book]) : firstPerBook(this.view?.passages ?? []).map((passage) => passage.key);
  }

  /**
   * Fill the class sheet from the desk: one extract per book, and the questions.
   */
  startSheet() {
    if (!this.view) return refuse("Open an event or ask a question first.");
    const event = this.events.get(this.view.id);
    const keys = this.leads();
    this.sheet = {
      ...Desk.emptySheet(),
      title: this.view.question,
      intro: event ? event.fact : "",
      questions: event ? [...event.discuss] : [],
    };
    for (const key of keys) this.toggleExtract(key);
    this.onChange();
    return { ok: true, sheet: this.sheetSummary() };
  }

  /**
   * Write the words of the class sheet. The extracts keep their original words. Each may get a
   * translation into the language of the sheet.
   *
   * @param {{title: string, language: string, intro: string, questions: string[], translations?: {ref: string, text: string}[]}} words
   */
  writeSheet({ title, language, intro, questions, translations = [] }) {
    if (!this.sheet.extracts.length) {
      const started = this.startSheet();
      if (!started.ok) return started;
    }
    const own = tidy(language).toLowerCase();
    // A translation says what its extract says. One much longer than the extract has translated
    // the passage around it as well, and would put words on the sheet that the extract lacks.
    for (const { ref, text } of translations) {
      const extract = this.sheet.extracts.find((entry) => entry.ref === ref);
      if (!extract || !text) continue;
      const [length, wanted] = [tidy(text).length, tidy(extract.text).length];
      if (length > Math.max(wanted * 1.35, wanted + 40) || length < wanted * 0.45 - 10)
        return refuse(
          `The translation of ${ref} has ${length} characters for an extract of ${wanted}. Translate only the extract's own words, which begin "${clip(extract.text, 60)}". Nothing changed.`,
        );
    }
    this.sheet = {
      ...this.sheet,
      extracts: this.sheet.extracts.map((extract) => {
        if (this.books.get(extract.book).languageName.toLowerCase() === own) return { ...extract, translation: "" };
        const given = translations.find((entry) => entry.ref === extract.ref);
        return given ? { ...extract, translation: clip(given.text, 600) } : extract;
      }),
      title: clip(title, 120),
      language: clip(language, 40),
      intro: clip(intro, 600),
      questions: questions
        .map((question) => clip(question, 260))
        .filter(Boolean)
        .slice(0, 6),
    };
    this.onChange();
    return { ok: true, sheet: this.sheetSummary() };
  }

  clearSheet() {
    if (!this.sheet.extracts.length && !this.sheet.questions.length) return refuse("The class sheet is already empty.");
    this.sheet = Desk.emptySheet();
    this.onChange();
    return { ok: true, extracts: 0 };
  }

  sheetSummary() {
    const { title, language, intro, questions } = this.sheet;
    const extracts = this.sheet.extracts.length
      ? this.sheet.extracts
      : this.leads().map((key) => {
          const passage = this.view.passages.find((entry) => entry.key === key);
          return { ref: passage.ref, book: passage.book, text: passage.quote || clipSentences(passage.text, 420) };
        });
    return {
      title,
      language,
      intro,
      questions,
      extracts: extracts.map(({ ref, book, text }) => ({
        ref,
        country: this.books.get(book).country,
        language: this.books.get(book).languageName,
        text,
      })),
    };
  }

  /**
   * What an agent may read of the desk.
   */
  snapshot() {
    if (!this.view) return { showing: "nothing", events: [...this.events.values()].map(({ id, title }) => ({ id, title })) };
    const { kind, id, title, question, passages, rows } = this.view;
    const event = this.events.get(id);
    return {
      showing: kind === "event" ? "prepared event" : "passages found for a question",
      ...(event ? { event: id, title, fact: event.fact, ...(event.note ? { note: event.note } : {}) } : {}),
      question,
      passages: passages.map(({ ref, book, page, text, translation }) => {
        const { country, year, languageName } = this.books.get(book);
        return { ref, country, year, language: languageName, page, text: clip(text, 700), ...(translation ? { translation } : {}) };
      }),
      comparison: rows.map((row) => ({
        ask: row.ask,
        cells: Object.entries(row.cells).map(([book, cell]) => ({
          country: this.books.get(book).country,
          quote: cell.quote,
          says: cell.says,
        })),
      })),
      sheet: this.sheetSummary(),
    };
  }
}

/** @param {any[]} passages */
function firstPerBook(passages) {
  const seen = new Set();
  return passages.filter(({ book }) => !seen.has(book) && seen.add(book));
}
