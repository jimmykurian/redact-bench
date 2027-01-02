// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What the browser entry needs from the outside (docs/reference/api.md, In a browser). No
// file this one reaches imports a node: module; tests/architecture/ follows the imports.

import { type GenerateOptions, generateCorpusWith } from "../app/generate.js";
import { corpusFromFiles } from "../app/load-corpus.js";
import type { CorpusFiles, RunFiles } from "../app/ports.js";
import { runFromFiles } from "../app/run-files.js";
import type { Corpus } from "../domain/corpus.js";
import type { Run } from "../domain/run.js";
import { sha256 } from "../domain/sha256.js";
import { PACKAGE_VERSION } from "./package-version.js";

/**
 * Generates a synthetic corpus in memory (docs/reference/generator.md), the same one
 * `generateCorpus` of `redact-bench` gives for the same options, digest included. Throws an
 * error whose message names the fix when an option is not valid.
 */
export function generateCorpus(options: GenerateOptions): Corpus {
  return generateCorpusWith(options, { digest: sha256, version: PACKAGE_VERSION });
}

/**
 * Reads a corpus from the bytes of `manifest.json` and `documents.jsonl`, and checks every
 * rule of docs/reference/corpus-format.md, the digest included. Throws when it is not valid.
 */
export function parseCorpus(files: CorpusFiles): Corpus {
  return corpusFromFiles(files, sha256);
}

/**
 * Reads a run from the bytes of `run.json` and `predictions.jsonl`
 * (docs/reference/reports.md). Throws when one of them is not valid.
 */
export function parseRun(files: RunFiles): Run {
  return runFromFiles(files);
}
