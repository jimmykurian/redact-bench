// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Exits with code 3 instead of answering the third document it is sent.
import { findSpans, serve } from "./protocol.mjs";

await serve({ name: "crashes-on-third", offsets: "utf16" }, (message, count) => {
  if (count === 3) process.exit(3);
  return { type: "result", id: message.id, spans: findSpans(message.text) };
});
