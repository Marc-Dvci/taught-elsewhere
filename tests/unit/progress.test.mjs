import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { statusTextForEvent } from "../../vendor/agentic-web/runtime/turn-status.js";
import { progress } from "../../room/progress.js";

describe("the line that shows progress", () => {
  it("never shows the name of a tool", async () => {
    const networks = await readFile(new URL("../../scripts/networks.mjs", import.meta.url), "utf8");
    const tools = [...new Set(networks.match(/website_\w+/g))];
    assert.ok(tools.length >= 8);
    for (const name of tools)
      for (const type of ["tool.started", "tool.completed", "tool.failed"]) {
        const line = progress(statusTextForEvent({ type, tool: { name } }));
        assert.doesNotMatch(line, /Website|Running|finished|could not complete/, line);
      }
  });

  it("says when answers are read and which shelf gave none", () => {
    assert.equal(progress("France 1913 finished; reviewing the result…"), "Reading the answers…");
    assert.equal(
      progress("France 1913 could not complete; continuing with available results…"),
      "France 1913 did not answer. Going on with the others…",
    );
    for (const line of ["Planning your request…", "Contacting France 1913…"]) assert.equal(progress(line), line);
  });
});
