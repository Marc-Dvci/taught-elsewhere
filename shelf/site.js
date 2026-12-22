// Connects this shelf's librarian to its page.

import { Assistant } from "./assistant.js";
import { reader } from "./reader.js";

const about = await reader.ready;
await new Assistant({
  greeting: `Ask what this book told children about an event, a person or a country. I search its ${about.pageCount} pages and open the one that answers.`,
}).start();
