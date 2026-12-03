// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What the use cases need from the outside. The adapters implement these.

/** The two files of a corpus directory, as bytes. */
export interface CorpusFiles {
  readonly manifest: Uint8Array;
  readonly documents: Uint8Array;
}

/** The two files of a run directory, as bytes. */
export interface RunFiles {
  readonly run: Uint8Array;
  readonly predictions: Uint8Array;
}

/** Reads and writes the directories redact-bench works on. */
export interface Storage {
  /** Rejects with an `io` error that names the missing file. */
  readCorpus(dir: string): Promise<CorpusFiles>;
  /** Rejects with an `io` error that names the missing file. */
  readRun(dir: string): Promise<RunFiles>;
  /** Writes text files into a directory, creating it when needed. */
  writeFiles(dir: string, files: Readonly<Record<string, string>>): Promise<void>;
}

/** The digest of some bytes, as `sha256:` and 64 hex digits. */
export type Digest = (bytes: Uint8Array) => string;
