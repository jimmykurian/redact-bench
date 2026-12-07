// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Validates every fixture, golden and frozen corpus file against the JSON Schemas in
// schemas/. The corpora under tests/fixtures/invalid/ are broken on purpose and skipped.
// Messages name the file, the line and the path; they never print a value.

import { readFileSync } from "node:fs";
import { gitFiles } from "./git-files.mjs";
import { checkSchema, validate } from "./json-schema.mjs";

const KINDS = [
  { schema: "manifest", lines: false, match: /(^|\/)manifest\.json$/ },
  { schema: "document", lines: true, match: /(^|\/)documents\.jsonl$/ },
  { schema: "prediction", lines: true, match: /(^|\/)predictions\.jsonl$/ },
  { schema: "report", lines: false, match: /(^|\/|\.)report\.json$/ },
  { schema: "run", lines: false, match: /(^|\/)run\.json$/ },
  { schema: "doctor", lines: false, match: /(^|\/|\.)doctor\.json$/ },
  { schema: "config", lines: false, match: /(^|\/|\.)config\.json$/ },
  { schema: "baseline", lines: false, match: /(^|\/|\.)baseline\.json$/ },
  ...["hello", "ready", "redact", "result", "error", "bye"].map((message) => ({
    schema: `protocol-${message}`,
    lines: false,
    match: new RegExp(`(^|/)protocol/${message}[^/]*\\.json$`),
  })),
];
const ROOTS = /^(tests\/fixtures|corpora|docs\/scoreboard)\//;
const SKIP = /^tests\/fixtures\/invalid\//;

const problems = [];
const schemas = new Map();
for (const { schema } of KINDS) {
  const path = `schemas/${schema}.schema.json`;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    checkSchema(parsed);
    schemas.set(schema, parsed);
  } catch (error) {
    problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const files = gitFiles().filter((file) => ROOTS.test(file) && !SKIP.test(file));
const checked = new Map(KINDS.map(({ schema }) => [schema, 0]));
for (const file of files) {
  const kind = KINDS.find(({ match }) => match.test(file));
  const schema = kind === undefined ? undefined : schemas.get(kind.schema);
  if (kind === undefined || schema === undefined) continue;
  checked.set(kind.schema, (checked.get(kind.schema) ?? 0) + 1);
  const text = readFileSync(file, "utf8");
  const entries = kind.lines
    ? text
        .split("\n")
        .map((line, index) => ({ at: `${file} line ${index + 1}`, text: line }))
        .filter((entry) => entry.text !== "")
    : [{ at: file, text }];
  for (const entry of entries) {
    let value;
    try {
      value = JSON.parse(entry.text);
    } catch {
      problems.push(`${entry.at}: is not JSON`);
      continue;
    }
    for (const error of validate(value, schema)) problems.push(`${entry.at}: ${error}`);
  }
}

for (const [schema, count] of checked) {
  if (count === 0 && schemas.has(schema)) {
    problems.push(
      `schemas/${schema}.schema.json: no fixture or golden was checked against it; add one under tests/fixtures/.`,
    );
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`lint:schemas: ${problem}`);
  console.error(`lint:schemas: FAIL, ${problems.length} problem(s).`);
  process.exit(1);
}
const summary = [...checked].map(([schema, count]) => `${count} ${schema}`).join(", ");
console.log(`lint:schemas: PASS (${summary} file(s) checked).`);
