// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A redactor to run as several copies. Each copy adds its process id to the file named by
// the first argument as it starts. The second argument says how it behaves:
//   work       answers every document, and holds the first of the corpus back
//   hang       never answers
//   disagree   declares a version that no other copy declares
import { appendFileSync } from "node:fs";
import { findSpans, serve } from "./protocol.mjs";

const [pids, behaviour] = process.argv.slice(2);
appendFileSync(pids, `${process.pid}\n`);

const version = behaviour === "disagree" ? String(process.pid) : "1.0.0";

await serve({ name: "copies", version, offsets: "utf16" }, async (message) => {
  if (behaviour === "hang") await new Promise(() => setInterval(() => undefined, 1000));
  if (message.id === "letter-000001") await new Promise((resolve) => setTimeout(resolve, 200));
  return { type: "result", id: message.id, spans: findSpans(message.text) };
});
