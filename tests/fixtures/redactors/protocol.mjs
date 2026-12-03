// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The plumbing the redactor doubles share: reads protocol messages and hands each
// document to `answer`, which returns the message to send back, or nothing.
import { createInterface } from "node:readline";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SSN = /[0-9]{3}-[0-9]{2}-[0-9]{4}/g;

/** The email addresses and SSNs of a text, as spans in UTF-16 units. */
export function findSpans(text) {
  return [EMAIL, SSN].flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
    })),
  );
}

export function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

/** Serves the protocol. `answer(message, count)` gets each request and its 1-based number. */
export async function serve(ready, answer) {
  let count = 0;
  for await (const line of createInterface({ input: process.stdin })) {
    const message = JSON.parse(line);
    if (message.type === "hello") send({ type: "ready", protocol: 1, ...ready });
    if (message.type === "bye") break;
    if (message.type !== "redact") continue;
    count += 1;
    const reply = await answer(message, count);
    if (reply !== undefined) send(reply);
  }
}
