// What this shelf shares with every other site: one read that searches the book. It returns only
// what the public page shows.

import { FIND } from "../book.js";

export function registerActions(actions) {
  actions.register({ ...FIND, availability: "bridge", callerOrigins: ["*"] });
}
