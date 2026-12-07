// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { type GenerateOptions, generateCorpusWith, writeCorpusTo } from "../app/generate.js";
import type { Corpus } from "../domain/corpus.js";
import { readPackageInfo } from "./package-info.js";
import { sha256 } from "./sha256.js";
import { fileStorage } from "./storage.js";

/**
 * Generates a synthetic corpus in memory (docs/reference/generator.md). The same seed, profile, document
 * count and noise settings give the same documents on every supported OS and Node
 * version. The corpus carries its counts and the SHA-256 digest of its documents.
 * Throws an error whose message names the fix when an option is not valid.
 */
export function generateCorpus(options: GenerateOptions): Corpus {
  return generateCorpusWith(options, { digest: sha256, version: readPackageInfo().version });
}

/**
 * Writes a corpus to a directory as `manifest.json` and `documents.jsonl` (docs/reference/corpus-format.md),
 * creating the directory when needed and replacing those two files when they exist.
 */
export function writeCorpus(dir: string, corpus: Corpus): Promise<void> {
  return writeCorpusTo(dir, corpus, fileStorage);
}
