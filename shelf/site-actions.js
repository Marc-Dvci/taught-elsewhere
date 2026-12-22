// The same search for this page's own agent, and one action that turns the page.

import { FIND } from "./book.js";
import { reader } from "./reader.js";

export function registerActions(actions) {
  actions.register(FIND);
  actions.register({
    name: "turn_to",
    description:
      "Open the scanned page that holds a passage and highlight the passage, so the visitor sees it. After your search, call it once with the ref of the passage that answers best, then answer.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string", minLength: 5, maxLength: 24, description: "The ref of a passage from website_find_passages." } },
      required: ["ref"],
      additionalProperties: false,
    },
    execute: ({ ref }) => reader.show(ref),
  });
}
