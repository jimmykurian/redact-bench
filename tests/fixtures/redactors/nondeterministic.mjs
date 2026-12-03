// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Answers every second request with one span fewer than it found.
import { findSpans, serve } from "./protocol.mjs";

await serve({ name: "nondeterministic", offsets: "utf16" }, (message, count) => ({
  type: "result",
  id: message.id,
  spans: findSpans(message.text).slice(count % 2 === 0 ? 1 : 0),
}));
