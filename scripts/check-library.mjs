import { loadLibrary } from "./library.mjs";
const { events, passages, problems } = await loadLibrary();
for (const event of events) {
  console.log(
    `\n${event.id}: ` +
      Object.entries(event.room)
        .map(([id, room]) => `${id} ${room.words} words, ${room.pages} pages`)
        .join(" | "),
  );
  console.log(
    "  " +
      Object.entries(event.quotes)
        .map(([key, q]) => `${key} p.${q.page || "?"} ${q.score ?? "-"}`)
        .join("  "),
  );
}
console.log("\npassages:", [...passages].map(([id, list]) => `${id} ${list.length}`).join(", "));
console.log(problems.length ? `\nPROBLEMS\n${problems.join("\n")}` : "\nNo problems.");
process.exitCode = problems.length ? 1 : 0;
