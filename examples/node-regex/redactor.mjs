// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A complete redact-bench redactor: it reads one JSON message per line on stdin and
// answers on stdout. Try it with:
//   redact-bench bench --corpus <corpus> -- node examples/node-regex/redactor.mjs
import { createInterface } from "node:readline";

const PATTERNS = [
  ["EMAIL", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ["US_SSN", /[0-9]{3}-[0-9]{2}-[0-9]{4}/g],
  ["PHONE", /\([0-9]{3}\) [0-9]{3}-[0-9]{4}/g],
];

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.type === "hello") {
    // JavaScript strings count in UTF-16 units, so that is the unit to declare.
    send({ type: "ready", protocol: 1, name: "node-regex", version: "1.0.0", offsets: "utf16" });
  } else if (message.type === "redact") {
    const spans = PATTERNS.flatMap(([label, pattern]) =>
      [...message.text.matchAll(pattern)].map((match) => ({
        start: match.index,
        end: match.index + match[0].length,
        label,
      })),
    );
    send({ type: "result", id: message.id, spans });
  } else if (message.type === "bye") {
    break;
  }
}
