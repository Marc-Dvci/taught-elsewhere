// Ask the ten published sites for their page, manifest, network and guide.
//
//   node scripts/check-live.mjs [local]

import { readJson } from "./library.mjs";

const mode = process.argv[2] ?? "production";
const sites = (await readJson("sites.json"))[mode];
const books = await readJson("books/books.json");
const urls = [
  sites.room,
  ...books.map((book, i) => sites.shelf.replace("{site}", book.site).replace("{port}", String((sites.firstPort ?? 0) + i))),
];

/** @param {string} url */
async function check(url) {
  const page = await fetch(`${url}/`);
  if (!page.ok || !(await page.text()).includes("<title>")) throw new Error(`page ${page.status}`);
  const manifest = await (await fetch(`${url}/agent-manifest.json`)).json();
  const { name } = manifest.networks[0];
  const network = await fetch(`${url}/${name}.network.json`);
  if (!network.ok || network.headers.get("access-control-allow-origin") !== "*") throw new Error("network not readable by other sites");
  const guide = await fetch(`${url}/guide/v1/chat/completions`, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
  });
  if (!guide.ok || !(await guide.json()).choices[0].message.content) throw new Error(`guide ${guide.status}`);
  return name;
}

const results = await Promise.allSettled(urls.map(check));
results.forEach((result, i) =>
  console.log(
    `${result.status === "fulfilled" ? "ok  " : "FAIL"} ${urls[i]} ${result.status === "fulfilled" ? result.value : result.reason.message}`,
  ),
);
if (results.some((result) => result.status === "rejected")) process.exitCode = 1;
