// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Greps the files git would commit for the private terms listed, one per line, in the
// file $SCRUB_TERMS_FILE names. The match is case-insensitive. Only file names are
// printed: the terms themselves must never reach a log. Unset, it warns and passes.

import { accessSync, constants, readFileSync } from "node:fs";
import { gitFiles } from "./git-files.mjs";

const termsFile = process.env.SCRUB_TERMS_FILE;
if (!termsFile) {
  console.log("scrub: warning: SCRUB_TERMS_FILE is not set, so nothing was checked; passing.");
  process.exit(0);
}
try {
  accessSync(termsFile, constants.R_OK);
} catch {
  console.error("scrub: SCRUB_TERMS_FILE is set but the file cannot be read; fix the path.");
  process.exit(1);
}

const terms = readFileSync(termsFile, "utf8")
  .split(/\r?\n/)
  .map((line) => line.trim().toLowerCase())
  .filter((line) => line !== "");
if (terms.length === 0) {
  console.log("scrub: warning: SCRUB_TERMS_FILE lists no terms, so nothing was checked; passing.");
  process.exit(0);
}

const hits = [];
for (const file of gitFiles()) {
  const bytes = readFileSync(file);
  if (bytes.includes(0)) continue; // a binary file
  const text = bytes.toString("utf8").toLowerCase();
  if (terms.some((term) => text.includes(term))) hits.push(file);
}

if (hits.length > 0) {
  console.error("scrub: private terms found in these files; remove them:");
  for (const file of hits) console.error(`  ${file}`);
  process.exit(1);
}
console.log("scrub: clean.");
