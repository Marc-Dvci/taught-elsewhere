// Serve the ten built sites once, then run the browser suites side by side against them.
//
//   node tests/e2e/run.mjs

import { spawn } from "node:child_process";
import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serveAll } from "../../scripts/serve.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const files = globSync("tests/e2e/*.test.mjs", { cwd: root });
const { close } = await serveAll("dist").catch((error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log("Testing the sites that `npm start` is already serving.");
  return { close: async () => {} };
});
const child = spawn(process.execPath, ["--test", `--test-concurrency=${files.length}`, ...files], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, SITES_SERVED: "1" },
});
const code = await new Promise((resolve) => child.once("exit", resolve));
await close();
process.exitCode = code ?? 1;
