// The actions the reading room's agents may call. Each one wraps a method of the page, so the
// agents and the page's own buttons follow the same rules.

import { room } from "./room.js";

const text = (description, maxLength, minLength = 1) => ({ type: "string", minLength, maxLength, description });
const REF = text("The ref of a passage, copied exactly, such as fr:163:4.", 24, 5);

export async function registerActions(actions) {
  const { events } = await room.ready;
  actions.register({
    name: "get_desk",
    description:
      "Read what lies on the desk: the event or question, the passages with their refs and exact text, the comparison and the class sheet. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => room.desk.snapshot(),
  });
  actions.register({
    name: "open_event",
    description:
      "Lay a prepared event on the desk: its passages, checked against the scans, and their comparison. It returns them. Use it when the visitor asks about one of these events in general.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { event: { type: "string", enum: events.map((event) => event.id), description: "The event to open." } },
      required: ["event"],
      additionalProperties: false,
    },
    execute: ({ event }) => room.openEvent(event),
  });
  actions.register({
    name: "lay_passages",
    description:
      "Lay the passages that the shelves found on the desk, side by side by country. Call it once, after the shelves have answered. It fetches each passage from its shelf and returns the exact texts.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        question: text("The visitor's question, as a short question.", 160, 3),
        passages: {
          type: "array",
          minItems: 1,
          maxItems: 8,
          description: "One or two passages per shelf that answered.",
          items: {
            type: "object",
            properties: {
              ref: REF,
              translation: text("English translation of the key sentence, for a passage that is not in English.", 500),
            },
            required: ["ref"],
            additionalProperties: false,
          },
        },
      },
      required: ["question", "passages"],
      additionalProperties: false,
    },
    execute: (args) => room.layPassages(args),
  });
  actions.register({
    name: "write_comparison",
    description:
      "Write the comparison under the passages. Every quotation must be copied word for word from the passage it cites. The page checks each one, leaves out those that do not match, and says why.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        rows: {
          type: "array",
          minItems: 1,
          maxItems: 4,
          items: {
            type: "object",
            properties: {
              ask: text("A short question the books answer differently.", 120, 4),
              cells: {
                type: "array",
                minItems: 1,
                maxItems: 8,
                items: {
                  type: "object",
                  properties: {
                    ref: REF,
                    quote: text("4 to 25 words copied exactly from this passage, in its own language, without gaps.", 320, 6),
                    says: text("Your summary in English, at most 10 words.", 110, 2),
                    translation: text("English translation of the quotation, when it is not in English.", 400),
                  },
                  required: ["ref", "quote", "says"],
                  additionalProperties: false,
                },
              },
            },
            required: ["ask", "cells"],
            additionalProperties: false,
          },
        },
      },
      required: ["rows"],
      additionalProperties: false,
    },
    execute: ({ rows }) => room.desk.compare(rows),
  });
  actions.register({
    name: "write_sheet",
    description:
      "Write the words of the printed class sheet: title, introduction and questions. The extracts are taken from the desk. Opens the sheet for the visitor, who can print it.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        title: text("The title of the sheet, in the sheet's language.", 120, 3),
        language: text("The language of the sheet, in English, such as French.", 40, 2),
        intro: text("Two or three neutral sentences for the pupils.", 600, 10),
        questions: { type: "array", minItems: 2, maxItems: 6, items: text("One question for the pupils.", 260, 5) },
        translations: {
          type: "array",
          maxItems: 6,
          description: "For each extract that is not in the sheet's language, its translation into that language.",
          items: {
            type: "object",
            properties: { ref: REF, text: text("The whole extract, translated.", 600, 3) },
            required: ["ref", "text"],
            additionalProperties: false,
          },
        },
      },
      required: ["title", "language", "intro", "questions"],
      additionalProperties: false,
    },
    execute: (args) => room.writeSheet(args),
  });
  actions.register({
    name: "clear_sheet",
    description:
      "Empty the class sheet: its extracts, introduction and questions. This cannot be undone. Call it only when the visitor asks for it.",
    effect: "irreversible",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => room.desk.clearSheet(),
  });
}
