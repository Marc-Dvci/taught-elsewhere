// The class sheet: one printed page with the extracts, questions and lines to write on.

import { excerpt, typeset } from "./core/text.mjs";
import { el } from "./dom.js";

const dialog = () => document.querySelector("#sheet");

/** @param {any} room */
export function openSheet(room) {
  draw(room);
  if (dialog().open) return;
  dialog().showModal();
  dialog().addEventListener("close", () => document.querySelector(".print-copy")?.remove(), { once: true });
}

/** @param {any} room */
export function refreshSheet(room) {
  if (dialog().open) draw(room);
}

const WORDS = {
  French: { lang: "fr", name: "Nom", date: "Date", from: "page" },
  German: { lang: "de", name: "Name", date: "Datum", from: "Seite" },
  Spanish: { lang: "es", name: "Nombre", date: "Fecha", from: "página" },
  English: { lang: "en", name: "Name", date: "Date", from: "page" },
};

/** @param {any} room */
function draw(room) {
  const { sheet } = room.desk;
  const words = WORDS[sheet.language] ?? { ...WORDS.English, lang: sheet.language && sheet.language !== "English" ? null : "en" };
  const event = room.desk.view?.id ?? "";
  const page = el(
    "div",
    { class: "a4" },
    el("div", { class: "name-line" }, el("span", {}, words.name), el("span", {}, words.date)),
    el("h2", { id: "sheet-title" }, sheet.title || "Class sheet"),
    sheet.intro ? el("p", { class: "intro" }, sheet.intro) : null,
    ...sheet.extracts.map((extract) => {
      const book = room.bookOf.get(extract.book);
      return el(
        "blockquote",
        { class: "extract", style: { "--pen": book.colour } },
        el("p", { lang: book.language }, typeset(excerpt(extract.text), book.language)),
        extract.translation ? el("p", { class: "tr", lang: words.lang }, extract.translation) : null,
        el("cite", {}, `${book.country}, ${book.year}. ${book.author}, ${book.title}, ${words.from} ${extract.page}.`),
      );
    }),
    sheet.questions.length
      ? el("ol", {}, ...sheet.questions.map((question) => el("li", {}, question, el("i", { "aria-hidden": "true" }))))
      : null,
    el(
      "p",
      { class: "source" },
      "Extracts from schoolbooks in the public domain, compared on Taught Elsewhere. Every quotation can be read on its scanned page there: ",
      el("span", {}, `${location.host}${event ? `/#${event}` : ""}`),
    ),
  );
  const tools = el(
    "div",
    { class: "sheet-tools" },
    el("button", { type: "button", class: "big", onclick: () => window.print() }, "Print or save as PDF"),
    el("button", { type: "button", class: "plain", onclick: () => adapt(room) }, "Rewrite for an age or a language"),
    el("button", { type: "button", class: "plain", onclick: () => clear(room) }, "Empty the sheet"),
    el("button", { type: "button", class: "plain push", onclick: () => dialog().close() }, "Close"),
  );
  dialog().replaceChildren(tools, page);
  // Browsers print an open dialog badly, so the printer gets a plain copy.
  document.querySelector(".print-copy")?.remove();
  const copy = el("div", { class: "print-copy", "aria-hidden": "true" }, page.cloneNode(true));
  copy.querySelector("[id]")?.removeAttribute("id");
  document.body.append(copy);
}

/** @param {any} room */
function adapt(room) {
  dialog().close();
  room.openDrawer(false);
  const input = document.querySelector("#ns-input");
  if (!input) return;
  input.value = "Rewrite the class sheet for 12-year-olds, in French.";
  input.focus();
  input.select();
}

/** @param {any} room */
async function clear(room) {
  const { Assistant } = await import("./assistant.js");
  const words = {
    title: "Empty the class sheet?",
    sentence: "Its extracts, introduction and questions will be gone. This cannot be undone.",
    confirm: "Empty the sheet",
    decline: "Keep the sheet",
  };
  if (await Assistant.confirm(words)) {
    room.desk.clearSheet();
    dialog().close();
  }
}
