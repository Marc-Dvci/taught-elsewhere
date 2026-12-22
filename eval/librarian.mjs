// Ask the nine librarians 36 questions with a real model, and score their answers.
//
//   MODEL_URL=http://localhost:8700/v1 MODEL_KEY=... node eval/librarian.mjs qwen3.8-flash
//   node eval/librarian.mjs --score        score the recorded answers again, without a model
//
// The prompt, the tool and the search are the ones the shelves publish.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadLibrary } from "../scripts/library.mjs";
import { shelfNetwork } from "../scripts/networks.mjs";
import { FIND_PASSAGES, findPassages } from "../core/librarian.mjs";
import { BookIndex } from "../core/search.mjs";

const RESULTS = new URL("results/", import.meta.url);
const REF = /\b[a-z]{2}:\d+:\d+\b/g;
const STEPS = 5;

/**
 * Score recorded answers against the labelled pages.
 *
 * @param {{id: string, leaves: number[]}[]} questions
 * @param {Record<string, {answer: string, seconds: number}>} answers
 * @param {Set<string>} known every ref that exists
 */
export function score(questions, answers, known) {
  const out = { found: 0, answerable: 0, silent: 0, absent: 0, refs: 0, invented: 0, unanswered: 0, misses: [], seconds: [] };
  for (const { id, leaves } of questions) {
    const { answer = "", seconds = 0 } = answers[id] ?? {};
    const refs = [...new Set(answer.match(REF) ?? [])];
    out.refs += refs.length;
    out.invented += refs.filter((ref) => !known.has(ref)).length;
    out.seconds.push(seconds);
    if (!answer) out.unanswered += 1;
    if (leaves.length) {
      out.answerable += 1;
      if (refs.some((ref) => leaves.includes(Number(ref.split(":")[1])))) out.found += 1;
      else out.misses.push(id);
    } else {
      out.absent += 1;
      if (answer && (/NOTHING FOUND|does not (mention|name|cover)|no mention/i.test(answer) || !refs.length)) out.silent += 1;
      else out.misses.push(id);
    }
  }
  out.seconds.sort((a, b) => a - b);
  return { ...out, seconds: out.seconds[Math.floor(out.seconds.length / 2)] };
}

async function ask({ url, key, model }, messages, tools) {
  const reply = await fetch(`${url}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model, messages, tools }),
  });
  if (!reply.ok) throw new Error(`${reply.status} ${(await reply.text()).slice(0, 200)}`);
  return (await reply.json()).choices[0].message;
}

async function answerOne(service, book, index, question) {
  const network = shelfNetwork(book);
  const strings = network.commondefs.replacement_strings;
  const system = network.tools[0].instructions.replace(/\{(\w+)\}/g, (whole, name) => strings[name] ?? whole);
  const messages = [
    { role: "system", content: system },
    { role: "user", content: question.ask },
  ];
  const tools = [
    {
      type: "function",
      function: { name: `website_${FIND_PASSAGES.name}`, description: FIND_PASSAGES.description, parameters: FIND_PASSAGES.inputSchema },
    },
  ];
  const kept = new Map();
  const store = { getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, value) };
  const started = Date.now();
  for (let step = 0; step < STEPS; step += 1) {
    const message = await ask(service, messages, tools);
    messages.push(message);
    if (!message.tool_calls?.length)
      return { answer: message.content ?? "", steps: step + 1, seconds: Math.round((Date.now() - started) / 100) / 10 };
    for (const call of message.tool_calls) {
      let result;
      try {
        result = {
          status: "succeeded",
          result: findPassages({ index, about: book }, JSON.parse(call.function.arguments), store, Date.now()),
        };
      } catch {
        result = "Error from tool: invalid arguments.";
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: typeof result === "string" ? result : JSON.stringify(result) });
    }
  }
  return { answer: "", steps: STEPS, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { questions } = JSON.parse(await readFile(new URL("questions.json", import.meta.url), "utf8"));
  const library = await loadLibrary();
  const known = new Set([...library.passages.values()].flat().map((passage) => passage.ref));
  await mkdir(RESULTS, { recursive: true });
  const models = process.argv.slice(2).filter((name) => name !== "--score");
  for (const model of models) {
    const service = { url: process.env.MODEL_URL ?? "http://localhost:11434/v1", key: process.env.MODEL_KEY ?? "", model };
    const books = new Map(
      library.books.map((book) => [
        book.id,
        {
          book,
          index: new BookIndex(
            library.passages
              .get(book.id)
              .map((p) => ({ ...p, page: library.pages.get(book.id).find((page) => page.leaf === p.leaf).printed })),
          ),
        },
      ]),
    );
    const answers = {};
    const queue = [...questions];
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        for (let question = queue.shift(); question; question = queue.shift()) {
          const { book, index } = books.get(question.book);
          answers[question.id] = await answerOne(service, book, index, question).catch((error) => ({
            answer: "",
            steps: 0,
            seconds: 0,
            error: error.message,
          }));
        }
      }),
    );
    await writeFile(
      new URL(`${model.replace(/[^\w.-]+/g, "_")}.json`, RESULTS),
      `${JSON.stringify({ model, answers: Object.fromEntries(questions.map(({ id }) => [id, answers[id]])) }, null, 1)}\n`,
    );
  }
  for (const file of (await readdir(RESULTS)).filter((name) => name.endsWith(".json"))) {
    const { model, answers } = JSON.parse(await readFile(new URL(file, RESULTS), "utf8"));
    const s = score(questions, answers, known);
    console.log(
      `${model}: right page ${s.found}/${s.answerable}, silence kept ${s.silent}/${s.absent}, invented refs ${s.invented}/${s.refs}, no answer ${s.unanswered}, median ${s.seconds} s${s.misses.length ? `, missed ${s.misses.join(" ")}` : ""}`,
    );
  }
}
