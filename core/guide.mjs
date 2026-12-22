// The guide behind the manifest's default model address. It is a set of rules that speaks the
// chat-completions format, so a visitor without a key can run the same agent network: it reads
// the agents' tools, calls them, and answers from what they return.

import { asksForSheet, changesSheet, clip, fold, tidy } from "./text.mjs";
import { terms } from "./search.mjs";

export const GUIDE_MODEL = "reading-room-guide";
const REF = /\b[a-z][a-z0-9-]*:\d+:\d+\b/g;

/**
 * @typedef {{role: string, content?: any, tool_calls?: any[], name?: string, tool_call_id?: string}} Message
 * @typedef {{content: string, calls: {name: string, args: object}[]}} Reply
 */

/** @param {any} content */
const plain = (content) =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part?.text ?? "").join(" ") : "";

/**
 * Which prepared event a message is about.
 *
 * @param {string} message
 * @param {{id: string, year: number, title: string, keywords: string[]}[]} events
 */
export function matchEvent(message, events) {
  const text = ` ${fold(message)} `;
  let best = null;
  for (const event of events) {
    if (text.includes(` ${fold(event.title)} `)) return event;
    let score = 0;
    for (const keyword of event.keywords) if (text.includes(` ${fold(keyword)} `)) score += /^\d+$/.test(keyword) ? 1.5 : 1;
    if (score > 0 && (!best || score > best.score)) best = { event, score };
  }
  return best?.event ?? null;
}

/**
 * Decide the next step of the conversation.
 *
 * @param {{messages: Message[], tools?: any[]}} request
 * @param {{books: any[], events: any[], examples?: any[]}} index
 * @returns {Reply}
 */
export function guide({ messages, tools = [] }, index) {
  const names = new Set(tools.map((tool) => tool?.function?.name).filter(Boolean));
  let last = -1;
  messages.forEach((message, i) => {
    if (message.role === "user") last = i;
  });
  const asked = tidy(plain(messages[last]?.content)).slice(0, 600);
  const before = tidy(plain(messages.slice(0, Math.max(last, 0)).findLast((message) => message.role === "user")?.content));
  const sheet = asksForSheet(asked) || (changesSheet(asked) && asksForSheet(before));
  const results = messages.slice(last + 1).filter((message) => message.role === "tool");
  const called = messages
    .slice(last + 1)
    .flatMap((message) => message.tool_calls ?? [])
    .map((call) => call.function?.name);
  if (names.has("website_find_passages")) return librarian(asked, results);
  if (names.has("website_lay_passages")) return frontDesk({ asked, sheet, results, called, names, index });
  return { content: "I can open the prepared events and search the nine books. Ask me about Waterloo, for example.", calls: [] };
}

/**
 * The librarian of one book: search, then hand back the best places.
 *
 * @param {string} asked
 * @param {Message[]} results
 * @returns {Reply}
 */
function librarian(asked, results) {
  if (!results.length)
    return {
      content: "",
      calls: [{ name: "website_find_passages", args: { words: terms(asked).slice(0, 8).join(" ") || asked.slice(0, 80), attempt: 1 } }],
    };
  const found = readResult(results[results.length - 1])?.passages ?? [];
  if (!found.length) return { content: "NOTHING FOUND: these words do not appear in this book.", calls: [] };
  const best = found.filter((passage) => passage.score >= found[0].score * 0.6).slice(0, 2);
  return { content: best.map(({ ref, page, text }) => `${ref} | page ${page || "?"} | ${clip(text, 200)}`).join("\n"), calls: [] };
}

/**
 * @param {Message} message
 */
function readResult(message) {
  try {
    const receipt = JSON.parse(plain(message.content));
    return receipt.status === "succeeded" ? receipt.result : null;
  } catch {
    return null;
  }
}

/**
 * The front desk: ask the shelves, lay what they found on the desk, say what is there.
 *
 * @param {{asked: string, sheet: boolean, results: Message[], called: string[], names: Set<string>, index: {books: any[], events: any[], examples?: any[]}}} turn
 * @returns {Reply}
 */
function frontDesk({ asked, sheet, results, called, names, index }) {
  if (sheet && !called.length) {
    return {
      content:
        "Writing the class sheet for an age or a language takes your own AI key: add one in AI model settings. The sheet in the books' own words is ready to print as it is.",
      calls: [],
    };
  }
  const example = index.examples?.find((entry) => fold(entry.ask) === fold(asked));
  const event = example ? null : matchEvent(asked, index.events);
  const useful = terms(asked).filter(
    (word) =>
      word.length > 2 &&
      !/^(hello|please|reply|one|short|sentence|automated|check|site|use|your|tools|help|partner|thanks?|hi)$/.test(word),
  );
  if (!event && !useful.length) {
    return {
      content: "Hello. Name an event, such as Waterloo or the War of 1812, and I will ask the schoolbooks of the countries involved.",
      calls: [],
    };
  }
  const ids = example ? Object.keys(example.shelves) : event?.books;
  const shelves = (ids ? ids.map((id) => index.books.find((book) => book.id === id)) : chooseShelves(asked, index.books)).filter((book) =>
    names.has(book.network),
  );
  const waiting = shelves.filter((book) => !called.includes(book.network));
  if (waiting.length && !called.includes("website_open_event") && !called.includes("website_lay_passages")) {
    const names = event?.keywords.filter((word) => !/^\d+$/.test(word) && !fold(event.title).includes(fold(word))).slice(0, 4) ?? [];
    const proper = (word) => word.replace(/(^|[\s-])\p{Ll}/gu, (first) => first.toUpperCase());
    const about = event
      ? `${event.title.replace(/^The /, "the ")}${names.length ? ` (${names.map(proper).join(", ")})` : ""}`
      : useful.slice(0, 8).join(" ");
    return {
      content: "",
      calls: waiting.map((book) => ({
        name: book.network,
        args: { request: clip(`What does your book say about ${example?.shelves[book.id] ?? about}?`, 135) },
      })),
    };
  }
  const answers = results.filter((result) => shelves.some((book) => book.network === result.name));
  const refs = [...new Set(answers.flatMap((result) => plain(result.content).match(REF) ?? []))];
  if (event && names.has("website_open_event")) {
    if (!called.includes("website_open_event")) return { content: "", calls: [{ name: "website_open_event", args: { event: event.id } }] };
    const silent = shelves.filter(
      (book) =>
        !(plain(answers.find((result) => result.name === book.network)?.content).match(REF) ?? []).some((ref) =>
          ref.startsWith(`${book.id}:`),
        ),
    );
    const note = silent.length
      ? ` I had no answer from ${silent.map((book) => book.country).join(" and ")} this time, so for that I used the page checked by hand.`
      : "";
    return {
      content: `**${event.question}** ${event.verdict}${note}\n\nEvery quotation on the desk links to its page. Add your own AI key to ask the books anything else.`,
      calls: [],
    };
  }
  if (refs.length && !called.includes("website_lay_passages")) {
    return {
      content: "",
      calls: [
        {
          name: "website_lay_passages",
          args: {
            question: clip(asked, 160),
            passages: refs
              .slice(0, 8)
              .map((ref) => ({ ref, ...(example?.translations[ref] ? { translation: example.translations[ref] } : {}) })),
          },
        },
      ],
    };
  }
  if (!refs.length) {
    return {
      content: `I asked ${shelves.map((book) => book.country).join(", ")} and found nothing for these words. Without an AI key I only match words, so try a name or a place as the book would print it.`,
      calls: [],
    };
  }
  const found = shelves.filter((book) => refs.some((ref) => ref.startsWith(`${book.id}:`)));
  return {
    content: `I laid ${refs.length} passages on the desk, from ${found.map((book) => `${book.country} (${book.year})`).join(", ")}. Without an AI key I match words only. With your key, the agents also translate and compare.`,
    calls: [],
  };
}

/**
 * The shelves to ask when no event fits: the countries named, or a varied four.
 *
 * @param {string} asked
 * @param {any[]} books
 */
function chooseShelves(asked, books) {
  const text = ` ${fold(asked)} `;
  const named = books.filter((book) => [book.country, book.adjective].some((name) => text.includes(` ${fold(name)} `)));
  const usual = ["en", "fr", "de", "us"].map((id) => books.find((book) => book.id === id)).filter(Boolean);
  return [...new Set([...named, ...(named.length >= 2 ? [] : usual)])].slice(0, 4);
}

/**
 * The reply as a chat-completions stream.
 *
 * @param {Reply} reply
 * @param {string} [id]
 * @returns {string}
 */
export function toStream({ content, calls }, id = "guide") {
  const head = { id, object: "chat.completion.chunk", created: 0, model: GUIDE_MODEL };
  const chunk = (delta, finish_reason = null) => `data: ${JSON.stringify({ ...head, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  let out = chunk({ role: "assistant", content: "" });
  if (content) out += chunk({ content });
  calls.forEach((call, i) => {
    out += chunk({
      tool_calls: [
        { index: i, id: `call_${id}_${i}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } },
      ],
    });
  });
  return `${out}${chunk({}, calls.length ? "tool_calls" : "stop")}data: [DONE]\n\n`;
}

/**
 * The reply as one chat-completions object, for callers that do not stream.
 *
 * @param {Reply} reply
 * @param {string} [id]
 */
export function toCompletion({ content, calls }, id = "guide") {
  return {
    id,
    object: "chat.completion",
    created: 0,
    model: GUIDE_MODEL,
    choices: [
      {
        index: 0,
        finish_reason: calls.length ? "tool_calls" : "stop",
        message: {
          role: "assistant",
          content: content || null,
          ...(calls.length
            ? {
                tool_calls: calls.map((call, i) => ({
                  id: `call_${id}_${i}`,
                  type: "function",
                  function: { name: call.name, arguments: JSON.stringify(call.args) },
                })),
              }
            : {}),
        },
      },
    ],
  };
}

const LIMIT = 200_000;

/**
 * Answer one HTTP request. Shared by the hosted function and the local server.
 *
 * @param {Request} request
 * @param {{books: any[], events: any[]}} index
 * @returns {Promise<Response>}
 */
export async function answer(request, index) {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST")
    return new Response("Send a chat-completions request with POST.", { status: 405, headers: { ...cors, "Content-Type": "text/plain" } });
  const text = await request.text();
  if (text.length > LIMIT)
    return new Response("This request is too long for the guide. Start a new chat.", {
      status: 413,
      headers: { ...cors, "Content-Type": "text/plain" },
    });
  let body;
  try {
    body = JSON.parse(text);
    if (!Array.isArray(body.messages) || !body.messages.length) throw new Error("no messages");
  } catch {
    return new Response("This is not a chat-completions request.", { status: 400, headers: { ...cors, "Content-Type": "text/plain" } });
  }
  const reply = guide(body, index);
  const id = `g${body.messages.length}`;
  if (body.stream)
    return new Response(toStream(reply, id), {
      headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
    });
  return Response.json(toCompletion(reply, id), { headers: { ...cors, "Cache-Control": "no-store" } });
}
