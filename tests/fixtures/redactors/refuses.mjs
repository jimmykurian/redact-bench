// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Answers the document whose id starts with its first argument with an "error" message,
// and wrong modes for two more arguments: a result with two modes, and a reversed span.
import { serve } from "./protocol.mjs";

const [refused = "", twoModes = "-", reversed = "-"] = process.argv.slice(2);

await serve({ name: "refuses", version: "0.3.1", offsets: "codepoint" }, ({ id }) => {
  if (id.startsWith(refused)) return { type: "error", id, message: "out of memory" };
  if (id.startsWith(twoModes)) return { type: "result", id, spans: [], masked: "" };
  if (id.startsWith(reversed)) return { type: "result", id, spans: [{ start: 5, end: 2 }] };
  return { type: "result", id, spans: [] };
});
