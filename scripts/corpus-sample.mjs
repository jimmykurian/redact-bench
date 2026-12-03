// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Writes eight generated documents (two per template, each clean and noisy) to
// ./artifacts/sample/ as plain text, for a person to read. `task corpus:sample` builds
// first; pass a seed after -- to see other documents.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateCorpus } from "../dist/index.js";

const seed = process.argv[2] ?? "sample";
const out = join("artifacts", "sample");
const corpus = generateCorpus({ seed, docs: 4 });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const document of corpus.documents) {
  const touched = document.entities
    .filter((entity) => entity.noise.length > 0)
    .map((entity) => `${entity.id} ${entity.type}: ${entity.noise.join(", ")}`);
  const notes = touched.length === 0 ? "" : `\n\n---- noise ----\n${touched.join("\n")}`;
  writeFileSync(join(out, `${document.id}.txt`), `${document.text}${notes}\n`);
}
console.log(
  `corpus:sample: wrote ${corpus.documents.length} documents from seed "${seed}" to ${out}.`,
);
