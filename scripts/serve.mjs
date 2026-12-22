// Serve the ten built sites on this computer, each on its own origin.
//
//   node scripts/serve.mjs [--out dist]

import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { answer } from "../core/guide.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
};

/**
 * Read a _headers file into rules, as the host does.
 *
 * @param {string} text
 * @returns {{pattern: RegExp, headers: [string, string][]}[]}
 */
export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split("\n")) {
    if (/^\S/.test(line))
      rules.push({
        pattern: new RegExp(
          `^${line
            .trim()
            .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
            .replace(/\*/g, ".*")}$`,
        ),
        headers: [],
      });
    else if (line.trim()) {
      const at = line.indexOf(":");
      rules[rules.length - 1].headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}

/**
 * @param {URL} site folder that holds public/ and guide-index.json
 * @param {string} url address the site is served at
 */
export async function serveSite(site, url) {
  const root = fileURLToPath(new URL("public/", site));
  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, url);
    if (pathname === "/guide/v1/chat/completions") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      // Read on each request, so a new build shows without a restart.
      const index = JSON.parse(await readFile(new URL("guide-index.json", site), "utf8"));
      const hasBody = !["GET", "HEAD"].includes(request.method);
      const reply = await answer(
        new Request(new URL(request.url, url), { method: request.method, body: hasBody ? Buffer.concat(chunks) : undefined }),
        index,
      );
      response.writeHead(reply.status, Object.fromEntries(reply.headers));
      response.end(Buffer.from(await reply.arrayBuffer()));
      return;
    }
    const path = normalize(decodeURIComponent(pathname.endsWith("/") ? `${pathname}index.html` : pathname));
    const headers = { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream", "Cache-Control": "no-store" };
    const rules = parseHeaders(await readFile(new URL("public/_headers", site), "utf8").catch(() => ""));
    for (const rule of rules) if (rule.pattern.test(pathname)) for (const [name, value] of rule.headers) headers[name] = value;
    try {
      if (path.split(sep).includes("..") || path.endsWith("_headers")) throw new Error("not served");
      const body = await readFile(root + path);
      response.writeHead(200, headers);
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not found");
    }
  });
  const { hostname, port } = new URL(url);
  await new Promise((resolve, reject) => {
    server.once("error", reject).listen(Number(port), hostname, () => resolve(null));
  });
  return server;
}

/** @param {string} [out] */
export async function serveAll(out = "dist") {
  const dist = new URL(`../${out}/`, import.meta.url);
  const sites = JSON.parse(await readFile(new URL("sites.json", dist), "utf8"));
  const servers = await Promise.all(sites.map((site) => serveSite(new URL(`${site.name}/`, dist), site.url)));
  return {
    sites,
    close: () => Promise.all(servers.map((server) => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const at = process.argv.indexOf("--out");
  const { sites } = await serveAll(at > 0 ? process.argv[at + 1] : "dist");
  for (const site of sites) console.log(`${site.name.padEnd(14)} ${site.url}/`);
  console.log("Open the first address. Press Ctrl+C to stop.");
}
