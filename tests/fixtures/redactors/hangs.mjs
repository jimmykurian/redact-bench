// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Never answers a document whose id starts with its first argument; with no argument it
// never answers at all. Other documents get an empty result.
import { serve } from "./protocol.mjs";

const prefix = process.argv[2] ?? "";

await serve({ name: "hangs", offsets: "codepoint" }, (message) =>
  message.id.startsWith(prefix)
    ? new Promise(() => setInterval(() => undefined, 1000))
    : { type: "result", id: message.id, spans: [] },
);
