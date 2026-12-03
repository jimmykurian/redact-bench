// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Declares code points and answers in UTF-16 units, as a JavaScript redactor does when
// its author never thought about the unit. Only a character outside the BMP shows it.
import { findSpans, serve } from "./protocol.mjs";

await serve({ name: "lies-about-offsets", version: "0.3.1", offsets: "codepoint" }, (message) => ({
  type: "result",
  id: message.id,
  spans: findSpans(message.text),
}));
