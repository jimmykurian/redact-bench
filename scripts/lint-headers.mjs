// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Checks that every .ts and .mjs file, YAML file and git hook has the copyright line in
// its first three lines (a shebang may come first). JSON, JSONL, Markdown, goldens and
// lockfiles are exempt. HEADER_FILES may name a file that lists paths one per line (the
// pre-commit hook passes its staged files that way).

import { existsSync, readFileSync } from "node:fs";
import { gitFiles } from "./git-files.mjs";

const HEADER =
  /Copyright \(c\) Jimmy Kurian 20\d{2}\. Licensed under the Apache License, Version 2\.0\./;
const CHECKED = /\.(ts|mts|cts|mjs|ya?ml)$|^\.githooks\//;
const EXEMPT = new Set(["pnpm-lock.yaml"]);

const listed = process.env.HEADER_FILES
  ? readFileSync(process.env.HEADER_FILES, "utf8")
      .split(/\r?\n/)
      .filter((line) => line !== "")
  : gitFiles();

const missing = [];
let checked = 0;
for (const file of listed) {
  if (!CHECKED.test(file) || EXEMPT.has(file) || !existsSync(file)) continue;
  checked += 1;
  const head = readFileSync(file, "utf8").split("\n", 3).join("\n");
  if (!HEADER.test(head)) missing.push(file);
}

for (const file of missing) {
  console.error(`lint:headers: ${file} has no copyright line in its first three lines; add it.`);
}
if (missing.length > 0) process.exit(1);
console.log(`lint:headers: ${checked} files checked, all have the copyright line.`);
