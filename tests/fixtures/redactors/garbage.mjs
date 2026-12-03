// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Prints a line that is not JSON on stdout instead of answering the second document it
// is sent, as a library that logs to stdout would.
import { findSpans, serve } from "./protocol.mjs";

await serve({ name: "garbage", offsets: "utf16" }, (message, count) => {
  if (count === 2) {
    process.stdout.write("loading model weights, please wait\n");
    return undefined;
  }
  return { type: "result", id: message.id, spans: findSpans(message.text) };
});
