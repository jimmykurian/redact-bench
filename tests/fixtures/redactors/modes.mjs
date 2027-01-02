// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Answers in the mode named by its first argument: "redacted" (with U+E000 as the
// sentinel), "masked" (with "*"), "mixed", which alternates between the two, "diff" (with a null
// sentinel), or "some-diff", which alternates between "masked" and "diff".
import { findSpans, serve } from "./protocol.mjs";

const mode = process.argv[2] ?? "redacted";
const SENTINEL = "\uE000";

function rewrite(text, replace) {
  let output = "";
  let position = 0;
  for (const span of findSpans(text).sort((a, b) => a.start - b.start)) {
    output += text.slice(position, span.start) + replace(text.slice(span.start, span.end));
    position = span.end;
  }
  return output + text.slice(position);
}

await serve({ name: `modes-${mode}`, offsets: "codepoint" }, ({ id, text }, count) => {
  const masked = mode === "masked" || (/^(mixed|some-diff)$/.test(mode) && count % 2 === 0);
  if (!masked && mode.endsWith("diff")) {
    return { type: "result", id, redacted: rewrite(text, () => "[REMOVED]"), sentinel: null };
  }
  return masked
    ? { type: "result", id, masked: rewrite(text, (value) => "*".repeat(value.length)) }
    : { type: "result", id, redacted: rewrite(text, () => SENTINEL), sentinel: SENTINEL };
});
