import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answer, guide, matchEvent, toStream } from "../../core/guide.mjs";

const index = {
  books: [
    { id: "en", network: "england_1911", country: "England", adjective: "English", year: 1911 },
    { id: "fr", network: "france_1913", country: "France", adjective: "French", year: 1913 },
    { id: "de", network: "bavaria_1889", country: "Germany", adjective: "German", year: 1889 },
    { id: "us", network: "usa_1922", country: "United States", adjective: "American", year: 1922 },
    { id: "ie", network: "ireland_1910", country: "Ireland", adjective: "Irish", year: 1910 },
  ],
  events: [
    {
      id: "waterloo",
      year: 1815,
      title: "The Battle of Waterloo",
      question: "Who won at Waterloo?",
      verdict: "Three battles.",
      keywords: ["waterloo", "wellington", "1815"],
      books: ["en", "de", "fr"],
    },
    {
      id: "war-of-1812",
      year: 1812,
      title: "The War of 1812",
      question: "Who won?",
      verdict: "It depends.",
      keywords: ["1812", "madison"],
      books: ["us", "en"],
    },
  ],
};
const tools = (...names) => names.map((name) => ({ type: "function", function: { name } }));
const ROOM = tools("website_open_event", "website_lay_passages", ...index.books.map((book) => book.network));
const user = (content) => ({ role: "user", content });
const called = (...calls) => ({ role: "assistant", tool_calls: calls.map((name) => ({ function: { name, arguments: "{}" } })) });
const result = (name, content) => ({ role: "tool", name, content });

describe("matchEvent", () => {
  it("knows an event by its title, its people or its year", () => {
    assert.equal(matchEvent("Tell me about the battle of Waterloo", index.events).id, "waterloo");
    assert.equal(matchEvent("what about MADISON?", index.events).id, "war-of-1812");
    assert.equal(matchEvent("1815", index.events).id, "waterloo");
  });
  it("matches whole words only", () => assert.equal(matchEvent("the year 18150", index.events), null));
});

describe("the front desk without a model", () => {
  it("asks every shelf of a prepared event in one step, with requests that fit the slip", () => {
    const { calls } = guide({ messages: [user("Who won at Waterloo?")], tools: ROOM }, index);
    assert.deepEqual(
      calls.map((call) => call.name),
      ["england_1911", "bavaria_1889", "france_1913"],
    );
    for (const call of calls) assert.ok(call.args.request.length < 140);
  });

  it("opens the event once the shelves have answered, then gives the verdict", () => {
    const messages = [
      user("Waterloo"),
      called("england_1911", "bavaria_1889", "france_1913"),
      result("england_1911", "en:243:5 | page 217"),
      result("bavaria_1889", "de:175:5 | page 166"),
      result("france_1913", "fr:163:7 | page 155"),
    ];
    const open = guide({ messages, tools: ROOM }, index);
    assert.deepEqual(open.calls, [{ name: "website_open_event", args: { event: "waterloo" } }]);
    const end = guide({ messages: [...messages, called("website_open_event"), result("website_open_event", "{}")], tools: ROOM }, index);
    assert.equal(end.calls.length, 0);
    assert.match(end.content, /Three battles/);
  });

  it("says which shelf did not answer", () => {
    const messages = [
      user("Waterloo"),
      called("england_1911", "bavaria_1889", "france_1913"),
      result("england_1911", "The user declined to contact"),
      result("bavaria_1889", "de:175:5"),
      result("france_1913", "fr:163:7"),
      called("website_open_event"),
      result("website_open_event", "{}"),
    ];
    assert.match(guide({ messages, tools: ROOM }, index).content, /no answer from England/);
  });

  it("asks the countries a free question names, then lays what they found", () => {
    const asked = [user("What do the Irish and English books say about potatoes?")];
    const { calls } = guide({ messages: asked, tools: ROOM }, index);
    assert.deepEqual(calls.map((call) => call.name).sort(), ["england_1911", "ireland_1910"]);
    const next = guide(
      {
        messages: [
          ...asked,
          called("england_1911", "ireland_1910"),
          result("england_1911", "en:260:3 | page 234"),
          result("ireland_1910", "ie:516:2 | page 490"),
        ],
        tools: ROOM,
      },
      index,
    );
    assert.deepEqual(next.calls[0].args.passages, [{ ref: "en:260:3" }, { ref: "ie:516:2" }]);
  });

  it("says so when the shelves found nothing", () => {
    const messages = [
      user("submarines"),
      called("england_1911", "france_1913", "bavaria_1889", "usa_1922"),
      ...["england_1911", "france_1913", "bavaria_1889", "usa_1922"].map((name) => result(name, "NOTHING FOUND")),
    ];
    assert.match(guide({ messages, tools: ROOM }, index).content, /found nothing/);
  });

  it("answers a request for a class sheet in words, and asks no shelf", () => {
    const reply = guide(
      { messages: [user("Ask the sheet writer to rewrite the class sheet for 12-year-olds, in Spanish.")], tools: ROOM },
      index,
    );
    assert.equal(reply.calls.length, 0);
    assert.match(reply.content, /own AI key/);
  });

  it("takes a short follow-up on the sheet as a request for the sheet", () => {
    const messages = [user("Rewrite the class sheet for 12-year-olds, in Spanish."), user("Now in German.")];
    const reply = guide({ messages, tools: ROOM }, index);
    assert.equal(reply.calls.length, 0);
    assert.match(reply.content, /own AI key/);
  });

  it("answers a greeting in words", () => {
    const reply = guide({ messages: [user("Hello. Please reply in one short sentence.")], tools: ROOM }, index);
    assert.equal(reply.calls.length, 0);
    assert.ok(reply.content.length > 10);
  });

  it("starts afresh with each message", () => {
    const messages = [
      user("Waterloo"),
      called("england_1911"),
      result("england_1911", "en:243:5"),
      { role: "assistant", content: "done" },
      user("Waterloo again"),
    ];
    assert.equal(guide({ messages, tools: ROOM }, index).calls.length, 3);
  });
});

describe("the librarian without a model", () => {
  const LIBRARY = tools("website_find_passages");
  const receipt = (passages) => result("website_find_passages", JSON.stringify({ status: "succeeded", result: { ok: true, passages } }));

  it("searches first, then hands back the best refs", () => {
    const first = guide({ messages: [user("What does your book say about Waterloo?")], tools: LIBRARY }, index);
    assert.equal(first.calls[0].name, "website_find_passages");
    assert.match(first.calls[0].args.words, /waterloo/);
    const second = guide(
      {
        messages: [
          user("Waterloo"),
          called("website_find_passages"),
          receipt([
            { ref: "en:243:5", page: "217", score: 9, text: "Wellington" },
            { ref: "en:3:1", page: "9", score: 1, text: "far away" },
          ]),
        ],
        tools: LIBRARY,
      },
      index,
    );
    assert.match(second.content, /en:243:5 \| page 217/);
    assert.doesNotMatch(second.content, /en:3:1/);
  });

  it("answers NOTHING FOUND when the search is empty or failed", () => {
    for (const outcome of [receipt([]), result("website_find_passages", "Error from tool")])
      assert.match(
        guide({ messages: [user("x y"), called("website_find_passages"), outcome], tools: LIBRARY }, index).content,
        /^NOTHING FOUND/,
      );
  });
});

describe("the guide over HTTP", () => {
  const post = (body) =>
    new Request("https://site.example/guide/v1/chat/completions", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("streams a reply that ends with DONE", async () => {
    const reply = await answer(post({ stream: true, messages: [user("hello")] }), index);
    assert.match(reply.headers.get("content-type"), /event-stream/);
    assert.match(await reply.text(), /data: \[DONE\]\n\n$/);
  });

  it("answers in one piece when asked not to stream", async () => {
    const body = await (await answer(post({ messages: [user("Waterloo")], tools: ROOM }), index)).json();
    assert.equal(body.choices[0].finish_reason, "tool_calls");
  });

  it("refuses a request that is not a chat, is too long, or uses another method", async () => {
    assert.equal((await answer(post("not json"), index)).status, 400);
    assert.equal((await answer(post({ messages: [] }), index)).status, 400);
    assert.equal((await answer(post("x".repeat(200_001)), index)).status, 413);
    assert.equal((await answer(new Request("https://site.example/", { method: "GET" }), index)).status, 405);
  });

  it("lets other sites' pages call it", async () => {
    const reply = await answer(new Request("https://site.example/", { method: "OPTIONS" }), index);
    assert.equal(reply.status, 204);
    assert.equal(reply.headers.get("access-control-allow-origin"), "*");
  });

  it("numbers several calls in one stream", () => {
    const stream = toStream({
      content: "",
      calls: [
        { name: "a", args: {} },
        { name: "b", args: {} },
      ],
    });
    assert.match(stream, /"index":0,"id":"call_guide_0"/);
    assert.match(stream, /"index":1,"id":"call_guide_1"/);
  });
});
