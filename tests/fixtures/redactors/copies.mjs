// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A redactor to run as several copies. Each copy adds its process id to the file named by
// the first argument as it starts. The second argument says how it behaves:
//   work       answers every document, and holds the first of the corpus back
//   restart    as work, but holds the first document until a third process has started
//   hang       never answers
//   disagree   declares a version that no other copy declares
//   lock       needs a file to itself, so only the first copy starts
// The rest are `id=failure` pairs for single documents: crash, garbage, hang or refuse.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { findSpans, serve } from "./protocol.mjs";

const [pids, behaviour, ...pairs] = process.argv.slice(2);
const failures = new Map(pairs.map((pair) => pair.split("=")));
appendFileSync(pids, `${process.pid}\n`);

if (behaviour === "lock") {
  try {
    writeFileSync(`${pids}.lock`, "", { flag: "wx" });
  } catch {
    process.exit(4);
  }
}

const version = behaviour === "disagree" ? String(process.pid) : "1.0.0";

await serve({ name: "copies", version, offsets: "utf16" }, async (message) => {
  const failure = failures.get(message.id);
  if (failure === "crash") process.exit(3);
  if (failure === "garbage") {
    process.stdout.write("this is not JSON\n");
    return undefined;
  }
  if (failure === "refuse") {
    return { type: "error", id: message.id, message: `refused ${message.id}` };
  }
  if (behaviour === "hang" || failure === "hang") {
    await new Promise(() => setInterval(() => undefined, 1000));
  }
  if (message.id === "letter-000001") {
    do await new Promise((resolve) => setTimeout(resolve, 200));
    while (behaviour === "restart" && readFileSync(pids, "utf8").trim().split("\n").length < 3);
  }
  return { type: "result", id: message.id, spans: findSpans(message.text) };
});
