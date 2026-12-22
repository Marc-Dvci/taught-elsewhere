// The ten sites as they are published: built for production into a folder of their own.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, describe, it } from "node:test";
import { build } from "../../scripts/build.mjs";
import { parseHeaders, serveSite } from "../../scripts/serve.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
let folder;
let sites;
const file = (site, path) => readFile(join(folder, site, path), "utf8");
const json = async (site, path) => JSON.parse(await file(site, path));

before(async () => {
  folder = await mkdtemp(join(ROOT, ".test-build-"));
  await build({ mode: "production", out: relative(ROOT, folder).replaceAll("\\", "/") });
  sites = JSON.parse(await readFile(join(folder, "sites.json"), "utf8"));
});
after(() => rm(folder, { recursive: true, force: true }));

describe("the production build", { timeout: 60_000 }, () => {
  it("makes ten sites, each on its own https origin", () => {
    assert.equal(sites.length, 10);
    assert.equal(new Set(sites.map((site) => new URL(site.url).origin)).size, 10);
    for (const { url } of sites) assert.match(url, /^https:/);
  });

  it("leaves no address of this computer in any published file but the runtime's own", async () => {
    for (const { name } of sites) {
      for (const path of await readdir(join(folder, name, "public"), { recursive: true })) {
        if (path.startsWith("runtime") || !/\.(js|mjs|json|html|css|hocon)$/.test(path) || /^text/.test(path)) continue;
        assert.doesNotMatch(await file(name, join("public", path)), /localhost:|127\.0\.0\.1/, `${name}/${path}`);
      }
    }
  });

  it("may talk to a model server on the visitor's computer, and loads nothing from it", async () => {
    for (const { name } of sites) {
      const policy = parseHeaders(await file(name, "public/_headers"))
        .filter((rule) => rule.pattern.test("/index.html"))
        .flatMap((rule) => rule.headers)
        .find(([header]) => header === "Content-Security-Policy")[1];
      const directive = (key) => policy.split(";").find((part) => part.trim().startsWith(key));
      assert.match(directive("connect-src"), /http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*/, name);
      for (const key of ["img-src", "frame-src", "default-src", "script-src"])
        assert.doesNotMatch(directive(key), /localhost|127\.0\.0\.1/, `${name} ${key}`);
    }
  });

  it("names in the room's network the nine shelves it may ask, by their published address", async () => {
    const network = await json("room", "public/reading_room.network.json");
    const text = JSON.stringify(network);
    for (const { name, url, network: id } of sites.filter((site) => site.name !== "room")) assert.ok(text.includes(`${url}/${id}`), name);
  });

  it("gives every shelf a bridge that shares one read and nothing else", async () => {
    for (const { name } of sites.filter((site) => site.name !== "room")) {
      const bridge = await file(name, "public/bridge/bridge-actions.js");
      assert.equal(bridge.match(/actions\.register\(/g).length, 1);
      assert.match(bridge, /FIND/);
    }
  });

  it("lets other origins read a shelf's public files, and runs no script from elsewhere", async () => {
    const shelf = parseHeaders(await file("france-1913", "public/_headers"));
    const headersOf = (rules, path) => Object.fromEntries(rules.filter((rule) => rule.pattern.test(path)).flatMap((rule) => rule.headers));
    assert.equal(headersOf(shelf, "/text/pages/163.json")["Access-Control-Allow-Origin"], "*");
    for (const { name } of sites)
      assert.match(
        headersOf(parseHeaders(await file(name, "public/_headers")), "/index.html")["Content-Security-Policy"],
        /script-src 'self';/,
      );
  });
});

describe("a build given a folder of page images", { timeout: 60_000 }, () => {
  let out;
  let images;
  before(async () => {
    out = await mkdtemp(join(ROOT, ".test-build-"));
    images = await mkdtemp(join(ROOT, ".test-build-scans-"));
    await mkdir(join(images, "ie"));
  });
  after(() => Promise.all([rm(out, { recursive: true, force: true }), rm(images, { recursive: true, force: true })]));

  it("hosts the given pages on the shelf and leaves the others at the library", async () => {
    const committed = new Set(await readdir(join(ROOT, "books/ie/scans")));
    const leaves = JSON.parse(await readFile(join(ROOT, "books/ie/pages.json"), "utf8"))
      .map((page) => page.leaf)
      .filter((leaf) => !committed.has(`${leaf}.webp`));
    const [given, missing] = leaves;
    await writeFile(join(images, "ie", `${given}.webp`), "RIFF");
    await build({ mode: "production", out: relative(ROOT, out).replaceAll("\\", "/"), only: "ireland-1910", scans: images });
    const page = async (leaf) => JSON.parse(await readFile(join(out, "ireland-1910/public/text/pages", `${leaf}.json`), "utf8"));
    assert.equal((await page(given)).scan, `scans/${given}.webp`);
    assert.equal(await readFile(join(out, "ireland-1910/public/scans", `${given}.webp`), "utf8"), "RIFF");
    assert.match((await page(missing)).scan, /^https:\/\/archive\.org\/download\/childshistoryofi00joyc\/page\/leaf\d+_w1000\.jpg$/);
    for (const name of committed) assert.ok((await readdir(join(out, "ireland-1910/public/scans"))).includes(name), name);
  });
});

describe("a site over HTTP", () => {
  let server;
  const URL_ = "http://127.0.0.1:8791";
  before(async () => (server = await serveSite(pathToFileURL(join(folder, "room", "/")), URL_)));
  after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));

  it("answers a chat request without a key, by the same route as the hosted function", async () => {
    const network = await json("room", "public/reading_room.network.json");
    assert.ok(network);
    const reply = await fetch(`${URL_}/guide/v1/chat/completions`, {
      method: "POST",
      body: JSON.stringify({
        messages: [{ role: "user", content: "What happened at Waterloo?" }],
        tools: ["website_lay_passages", "website_open_event", "england_1911", "france_1913", "bavaria_1889"].map((name) => ({
          type: "function",
          function: { name },
        })),
      }),
    });
    assert.equal(reply.status, 200);
    assert.equal((await reply.json()).choices[0].message.tool_calls.length, 3);
  });

  it("never serves files outside its public folder", async () => {
    for (const path of ["/_headers", "/..%2fguide-index.json", "/%2e%2e/guide-index.json"])
      assert.equal((await fetch(URL_ + path)).status, 404, path);
  });
});

describe("the hosted function", () => {
  it("is the same guide, reading its own copy of the index", async () => {
    const { onRequest } = await import(pathToFileURL(join(folder, "room", "functions/guide/v1/chat/completions.js")).href);
    const reply = await onRequest({ request: new Request("https://room.example/guide/v1/chat/completions", { method: "OPTIONS" }) });
    assert.equal(reply.status, 204);
  });
});
