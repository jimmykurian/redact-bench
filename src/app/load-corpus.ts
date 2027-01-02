// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { Corpus, ValidationIssue } from "../domain/corpus.js";
import { parseCorpus } from "../domain/corpus-parse.js";
import { CorpusValidationError } from "../domain/errors.js";
import type { CorpusFiles, Digest, Storage } from "./ports.js";

/** What reading a corpus needs. */
export interface CorpusPorts {
  readonly storage: Storage;
  readonly digest: Digest;
}

/** A corpus read from its files, or every reason it is not valid. */
export type CorpusCheck =
  | { readonly ok: true; readonly corpus: Corpus }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

function decode(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

// Checks the digest against the bytes, and every rule of docs/reference/corpus-format.md.
function checkCorpusFiles(files: CorpusFiles, digest: Digest): CorpusCheck {
  const manifest = decode(files.manifest);
  const documents = decode(files.documents);
  const issues: ValidationIssue[] = [];
  for (const [name, text] of [
    ["manifest.json", manifest],
    ["documents.jsonl", documents],
  ] as const) {
    if (text === undefined) {
      issues.push({ rule: "json", message: `${name} is not valid UTF-8; save it as UTF-8.` });
    }
  }
  if (manifest === undefined || documents === undefined) return { ok: false, issues };
  return parseCorpus({ manifest, documents, digest: digest(files.documents) });
}

function corpusOf(checked: CorpusCheck): Corpus {
  if (!checked.ok) throw new CorpusValidationError(checked.issues);
  return checked.corpus;
}

/** Reads a corpus from its two files. Throws a {@link CorpusValidationError} when it is not valid. */
export function corpusFromFiles(files: CorpusFiles, digest: Digest): Corpus {
  return corpusOf(checkCorpusFiles(files, digest));
}

/**
 * The validate use case: reads a corpus directory, checks the digest against the bytes
 * on disk, and runs every rule of docs/reference/corpus-format.md.
 */
export async function checkCorpusDirectory(dir: string, ports: CorpusPorts): Promise<CorpusCheck> {
  return checkCorpusFiles(await ports.storage.readCorpus(dir), ports.digest);
}

/** Reads a corpus directory. Rejects with a {@link CorpusValidationError} when it is not valid. */
export async function loadCorpus(dir: string, ports: CorpusPorts): Promise<Corpus> {
  return corpusOf(await checkCorpusDirectory(dir, ports));
}
