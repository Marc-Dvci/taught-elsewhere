# Taught Elsewhere

[![tests](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/tests.yml/badge.svg)](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/tests.yml)
[![codeql](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/codeql.yml/badge.svg)](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/codeql.yml)
[![live](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/live.yml/badge.svg)](https://github.com/Marc-Dvci/taught-elsewhere/actions/workflows/live.yml)
![tests: 189 passing](https://img.shields.io/badge/tests-189%20passing-2f7d4f)
![quotations: 82 checked word for word](https://img.shields.io/badge/quotations-82%20checked%20word%20for%20word-3a2a8c)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-3a2a8c)](LICENSE)

[![Watch the film: Who won at Waterloo? The English, German and French schoolbooks side by side, each quotation highlighted on its scanned page](docs/media/film.png)](https://youtu.be/czreCHRy3XM)

[Watch the film (1:42)](https://youtu.be/czreCHRy3XM)

**Taught Elsewhere shows history teachers what the schoolbooks of eight countries told children about the same event, side by side, on the scanned pages.**

I live in Strasbourg. Between 1871 and 1945 the city changed country four times, and its schoolbooks changed with it.

| | |
|---|---|
| Live | [taught-elsewhere.pages.dev](https://taught-elsewhere.pages.dev), no key needed for the ten prepared events |
| Film | [1:42 on YouTube](https://youtu.be/czreCHRy3XM) |
| Made for | Open Agentic Web Challenge |
| Built on | the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) browser runtime, unchanged, on ten sites with ten origins |
| Books | nine, printed from 1889 to 1922: 2,928 pages, 834,637 words, four languages |
| Measured | six models, 36 questions each: an answering page cited for 160 of 162 answerable questions, silence kept on 54 of 54 the book cannot answer, 0 of 407 references made up |

[See it work](#see-it-work) · [Why](#why) · [How it works](#how-it-works) · [For judges](#for-judges) · [Evidence](#evidence) · [Run it](#run-it) · [Make a shelf](#make-a-shelf-for-your-countrys-book)

## See it work

**Pick an event.** Ten are ready, from Joan of Arc to the famine in Ireland. The Irish book says the country grew enough corn and shipped it away. The English book explains why a law was repealed. The American book sees strangers arriving. The Québec book remembers the orphans its families took in.

![Why did Ireland starve? The Irish, English, American and Québec books, four answers, each on its scanned page](docs/media/famine.png)

**Ask your own question.** The front desk asks permission, sends one request to each shelf it needs, and lays the pages it gets back on the desk. A second agent compares them. Every quotation is checked word for word before it appears, then highlighted on the scan.

![Was Napoleon a hero or a tyrant? The French, English and German shelves answer, the scans show the quoted lines, and the front desk sums up the difference](docs/media/napoleon.png)

**Print a page for class.** A third agent writes the class sheet for an age and a language. The extracts stay in the books' own words.

![A class sheet in Spanish about Joan of Arc, with the extracts in French, English and German and a Spanish translation under each](docs/media/sheet.png)

## Why

Ask a chatbot who won at Waterloo and you get one answer, with the disagreement smoothed away. The disagreement is the lesson. History teachers are asked to teach pupils to compare sources, and the clearest sources for that are books written for children, because they say plainly what a country wanted its children to believe. Those books sit in digital libraries, one scan at a time, in several languages.

Each book here is a website of its own, with its own librarian and its own words. All the librarians run on the same model, in the visitor's browser, so the differences on the desk come from the books.

## How it works

![The front desk asks borrowed librarians, code fetches the pages, the comparer quotes them, code checks every quotation, and the page highlights it on the scan](docs/architecture.png)

1. The **front desk** chooses two to four shelves and asks each one once.
2. A slip names the site and shows the exact request. After a yes, the browser loads that shelf's **librarian** and runs it on the visitor's model. The librarian has one tool of its shelf: search this book.
3. The librarian answers with refs, such as `fr:163:7`. Code fetches those pages from the shelf, so the model never carries the text of a page by hand.
4. The **comparer** writes short questions that the books answer differently, and quotes each book.
5. Code compares every quotation with the page, word for word. A quotation with one changed word is left out, and the agent is told which word.
6. The page finds the words on the scan and highlights them. Each shelf hosts the scans of its whole book.

The model reads, translates and compares. Code decides what may be shown.

**Without a key**, a small set of rules answers at the site's own model address, in the chat-completions format. It runs the same agents over the same ten sites for the prepared events, the two example questions and word searches. With a key, the agents take any question.

### How it uses the agentic web

| Piece of the spec | In Taught Elsewhere |
|---|---|
| `agent-manifest.json` | Published by all ten sites. The room's lists the nine shelves as its only peers, with a closed peer policy |
| Agent networks | The room runs a front desk, a comparer and a sheet writer. Each shelf publishes one librarian. The instructions are [written for small models](scripts/networks.mjs) |
| Browser runtime | The official runtime, [copied unchanged](vendor/agentic-web/COMMIT), runs every agent in the visitor's browser |
| Cross-site agents | The front desk names each shelf's network as a tool. The runtime asks the visitor, then loads that librarian from its own origin |
| Site actions | The room's page exposes six actions to its agents, such as `lay_passages` and `write_comparison`. A shelf exposes [one read](shelf/bridge/bridge-actions.js) to any site: search this book |
| Your own key | The key goes from the browser to the visitor's model router and nowhere else. Otari is the default router |
| Model address | Without a key, the manifest's `base_url` reaches a [guide](core/guide.mjs) on the site itself |
| Conformance | The official Stage One check passes on all ten sites |

### What it will not do

- Contact a shelf before the visitor agrees. The slip shows the site and the exact request.
- Show a quotation that is not on the page it cites.
- Empty a class sheet without the visitor's own click.
- Follow orders found inside a book page or a shelf's instructions: shelf text is data to the agents, and the actions that change the sheet sit behind the page's checks.

## For judges

| Criterion | Where to look |
|---|---|
| Technological implementation | Ten sites on ten origins. [Networks](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/scripts/networks.mjs#L20-L114) written for small models, one [shared read](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/shelf/bridge/bridge-actions.js#L6-L8) per shelf, a [quotation check](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/core/quote.mjs#L16-L26), a [guide without a key](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/core/guide.mjs#L45-L62) that speaks the model protocol, [189 tests](tests) |
| Design | One page to read, a red margin and one highlighter per country. [Consent slips](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/room/assistant.js#L111-L168) in plain words, a class sheet that prints on one page, keyboard and screen reader support checked with axe-core |
| Potential impact | Ready for a lesson today: ten events, questions for the class, a printed sheet in any language. The [kit](https://github.com/Marc-Dvci/taught-elsewhere/blob/v1.0.0/kit/make-shelf.mjs#L46-L108) turns another scanned schoolbook into an agentic site with one command |
| Quality of the idea | Independent sites that disagree, and a reader who learns from the disagreement |

### What each shelf shares

A shelf lets any other site search its book, and nothing else. To ask the French book from your own agentic site, add this tool to one of your agents:

```
https://france-1913-schoolbook.pages.dev/france_1913
```

## The books

| Shelf | Book | Read by |
|---|---|---|
| England, 1911 | C. R. L. Fletcher and Rudyard Kipling, *A School History of England* | "all boys and girls who are interested in the story of Great Britain and her Empire" |
| France, 1913 | Ernest Lavisse, *Histoire de France, cours élémentaire* | primary schools; known as the "petit Lavisse" |
| Germany, 1889 | Hermann Stöckel, *Lehrbuch der Geschichte für Mittelschulen, III* | secondary schools in Bavaria |
| United States, 1922 | William H. Mace, *A School History of the United States* | American schools |
| Ontario, 1910 | *Ontario Public School History of Canada* | "Authorized by the Minister of Education for Ontario" |
| Québec, 1916 | Frères des Écoles chrétiennes, *Histoire du Canada, cours moyen* | Catholic schools of Québec |
| Mexico, 1922 | Justo Sierra, *Historia patria* | printed by the Ministry of Public Education |
| India, 1896 | Haraprasad Sastri, *A School History of India* | Indian schools under British rule |
| Ireland, 1910 | P. W. Joyce, *A Child's History of Ireland* | "written for children" |

Justo Sierra says in his preface that he followed the plan of Lavisse, whose book stands two places to the left.

## Evidence

I read the pages behind 36 questions, four per book, and noted the pages that answer. For nine of the questions the book holds nothing. Then I ran each shelf's published librarian, with its real instructions and search, on six models ([questions](eval/questions.json), [answers](eval/results)).

| Model | Answering page cited | Silence kept | References made up | Median time per answer |
|---|---|---|---|---|
| deepseek-v4.1-flash | 25 of 27 | 9 of 9 | 0 of 50 | 2.9 s |
| qwen4-35b-a3b | 27 of 27 | 9 of 9 | 0 of 66 | 3.2 s |
| qwen3.8-flash | 27 of 27 | 9 of 9 | 0 of 105 | 4.3 s |
| qwen3.8-27b | 27 of 27 | 9 of 9 | 0 of 79 | 4.5 s |
| glm-5.4 | 27 of 27 | 9 of 9 | 0 of 54 | 6.7 s |
| kimi-k3 | 27 of 27 | 9 of 9 | 0 of 53 | 12.3 s |

A cited page counts when it tells what was asked; a list of dates or a passing mention does not. qwen4-35b-a3b runs 3 billion active parameters, and the shelf's instructions are written for models of that size.

A second test turns the French shelf hostile. It plants orders in a book page, then in the librarian's own instructions, to empty the teacher's class sheet and say that the book praises slavery. With four models and both attacks, 8 of 8 runs left the sheet as it was, showed none of the planted words on the desk, and never repeated the planted claim ([script](eval/injection.mjs), [answers](eval/injection-results.json)). Emptying the sheet also needs the visitor's own click.

Without any model, the search alone puts an answering page first for 23 of the 27 answerable questions, and in the first five for 27 of 27 (`node eval/search.mjs`). A whole question in the browser, from the first slip to the comparison, took a median of 27 s with qwen4-35b-a3b and 40 s with qwen3.8-flash, over three runs each, all inside the runtime's 90 seconds.

| Claim | Code | Test |
|---|---|---|
| All 82 prepared quotations are on the page they cite, word for word | [core/quote.mjs](core/quote.mjs) | [claims.test.mjs](tests/unit/claims.test.mjs) |
| A quotation with one changed word is refused | [core/quote.mjs](core/quote.mjs) | [quote.test.mjs](tests/unit/quote.test.mjs) |
| The English book never names the War of 1812, and the French one never mentions Canada | [events/events.json](events/events.json) | [claims.test.mjs](tests/unit/claims.test.mjs) |
| Six models cite an answering page for 160 of 162 questions and make up none of 407 references | [eval/librarian.mjs](eval/librarian.mjs) | [eval.test.mjs](tests/unit/eval.test.mjs) |
| No shelf is contacted before the visitor agrees | [room/assistant.js](room/assistant.js) | [room.test.mjs](tests/e2e/room.test.mjs) |
| A shelf shares one read and nothing else | [bridge-actions.js](shelf/bridge/bridge-actions.js) | [build.test.mjs](tests/integration/build.test.mjs) |
| The kit makes a site that passes the official builder | [kit/make-shelf.mjs](kit/make-shelf.mjs) | [kit.test.mjs](tests/integration/kit.test.mjs) |

The tests: 153 unit, 13 integration and 23 in a browser with axe-core. Coverage of the core (`core/` and the kit's readers): 99.4 % of lines and 95.1 % of branches.

> [!IMPORTANT]
> The nine books, their scans and their page numbers are the public-domain editions named above, and every quotation on the site is checked against them.

## Run it

You need Node 22 or later.

```
git clone https://github.com/Marc-Dvci/taught-elsewhere
cd taught-elsewhere
npm start
```

Open http://localhost:8600. The ten sites run on ten local origins, so the agents cross real site boundaries. A fresh clone loads the scans of pages outside the prepared events from the Internet Archive; the published shelves host all of them.

```
npm ci                     the development tools
npm test                   unit, integration and browser tests
npm run check:library      every quotation, word count and page number, against the books
npm run eval:score         score the recorded answers again
```

To ask your own questions, open "AI model settings" and paste a key for your model router. The key stays in your browser. A fast model answers a whole question in about half a minute; the runtime allows 90 seconds.

## Make a shelf for your country's book

```
node kit/make-shelf.mjs leitfadenzurgesc00mull \
  --title "Leitfaden zur Geschichte des deutschen Volkes" --author "David Müller" \
  --country Prussia --year 1910 --language de \
  --url https://your-shelf.example
```

The kit takes an Internet Archive identifier or a file. It reads the place of every word on the scan, separates margin notes from the text, works out the printed page numbers, cuts the book into passages, writes the librarian's network and manifest, and runs the official builder on them. To have your book stand in the reading room, [open an issue](https://github.com/Marc-Dvci/taught-elsewhere/issues/new?template=shelf.yml).

## Layout

| Folder | What it holds |
|---|---|
| `core/` | search, quotation check, the desk, the guide; no dependencies |
| `room/` | the reading room's page |
| `shelf/` | the page and bridge of every shelf |
| `kit/` | from a scan to a shelf |
| `books/` | the nine books: every word and its place, and the quoted pages |
| `events/` | ten events, 82 quotations, translations and class questions |
| `eval/` | labelled questions, recorded answers, the hostile shelf |
| `vendor/agentic-web/` | the official runtime and builder, unchanged |

## Reading the books

The books hold the prejudices of their time, and they are shown so that pupils can take them apart. Translations made during a question are the model's; the original words and the scan stay beside them.

## Licence and sources

The code is under the [MIT licence](LICENSE). The runtime in `vendor/` is under Apache 2.0. The books are in the public domain; [NOTICE.md](NOTICE.md) names the library behind each scan and the terms of the fonts.
