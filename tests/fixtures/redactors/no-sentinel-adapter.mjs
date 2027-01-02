// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// An in-process redactor that deletes what it finds and cannot set a sentinel.
export default {
  name: "no-sentinel-adapter",
  redact: (text) => ({
    redacted: text.replaceAll(/\d{3}-\d{2}-\d{4}/g, ""),
    sentinel: null,
  }),
};
