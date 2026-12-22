// Connects the reading room to its agents.

import { Assistant } from "./assistant.js";
import { room } from "./room.js";

const { books } = await room.ready;
const partners = new Map(
  books.map((book) => [new URL(book.url).host, { name: `the ${book.adjective} schoolbook`, colour: book.colour, id: book.id }]),
);

const assistant = new Assistant({
  greeting:
    "Ask how the schoolbooks tell an event, a person or a country. I ask the shelves, lay their pages side by side, and a second agent compares them. A third writes class sheets, in any language.",
  partners,
  dialogs: {
    clear_sheet: {
      title: "Empty the class sheet?",
      sentence: "Its extracts, introduction and questions will be gone. This cannot be undone.",
      confirm: "Empty the sheet",
      decline: "Keep the sheet",
    },
  },
  onPartner: (host, state) => room.markShelf(partners.get(host).id, state),
  onTurn: (running, asked, answer) => {
    room.markBusy(running);
    room.followSheet(running, asked, answer);
  },
  before: (asked) => room.sheetConversation(asked),
});
room.assistant = assistant;
await assistant.start();
// A visitor may ask for the settings before the agents are ready.
if (room.settingsWanted) room.openDrawer(true);
room.connected();
