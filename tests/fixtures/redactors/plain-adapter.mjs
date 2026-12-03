// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// An adapter module whose default export is a redactor object: it masks every digit.
export default {
  name: "plain-adapter",
  redact: (text) => ({ masked: text.replace(/[0-9]/g, "#") }),
};
