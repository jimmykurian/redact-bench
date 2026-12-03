// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// An adapter module whose synchronous `redact` never returns for a text that contains
// the `contains` option; with no option it never returns at all. Only a worker thread
// that is terminated can get past it.
export default function build(options) {
  const marker = typeof options.contains === "string" ? options.contains : "";
  return {
    name: "sync-hang-adapter",
    version: "0.3.1",
    redact(text) {
      if (text.includes(marker)) for (;;);
      return { spans: [] };
    },
  };
}
