// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What the use cases need from the outside. The adapters implement these.

import type { PageReading } from "../domain/ocr.js";
import type { RedactorReady } from "../domain/protocol.js";
import type { Run } from "../domain/run.js";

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
  /**
   * Reads a corpus directory, or the frozen corpus of that name. Rejects with an `io`
   * error that names the missing file.
   */
  readCorpus(dirOrName: string): Promise<CorpusFiles>;
  /** Rejects with an `io` error that names the missing file. */
  readRun(dir: string): Promise<RunFiles>;
  /** Whether a file or a directory is already at this path. */
  exists(path: string): Promise<boolean>;
  /** Writes text files into a directory, creating it when needed. */
  writeFiles(dir: string, files: Readonly<Record<string, string>>): Promise<void>;
  /** Removes files from a directory. A file that is not there is not an error. */
  removeFiles(dir: string, names: readonly string[]): Promise<void>;
  /** Reads one file as bytes, or resolves to `undefined` when there is no such file. */
  readFile(path: string): Promise<Uint8Array | undefined>;
  /** Writes one text file, creating its directory when needed. */
  writeFile(path: string, text: string): Promise<void>;
}

/** The digest of some bytes, as `sha256:` and 64 hex digits. */
export type Digest = (bytes: Uint8Array) => string;

/** What a redactor answered to one request, before its shape is checked. */
export type LinkReply =
  | { readonly kind: "result"; readonly result: unknown }
  | { readonly kind: "error"; readonly message: string };

/** A link that broke while a request was in flight: the redactor has to be started again. */
export class LinkFailure extends Error {
  readonly kind: "crashed" | "protocol";

  constructor(kind: "crashed" | "protocol", message: string) {
    super(message);
    this.name = "LinkFailure";
    this.kind = kind;
  }
}

/**
 * A redactor that runs somewhere it can be stopped: a child process or a worker thread.
 * One request is in flight at a time.
 */
export interface RedactorLink {
  /** Starts the redactor. Rejects with a `RedactBenchError` when it cannot be used. */
  start(): Promise<RedactorReady>;
  /** Sends one document. Rejects with a {@link LinkFailure} when the link breaks. */
  request(id: string, text: string): Promise<LinkReply>;
  /** Says goodbye and waits for the redactor to end. */
  close(): Promise<void>;
  /** Stops the redactor now, whatever it is doing. */
  stop(): Promise<void>;
}

/** Draws texts as pages and reads them back. Several pages may be in flight at a time. */
export interface OcrEngine {
  readonly name: string;
  /** How many pages to have in flight. */
  readonly parallel: number;
  /** Checks that the engine can be used, and resolves to its version. */
  open(): Promise<string>;
  /** Rejects with a `RedactBenchError` that names the document and never its text. */
  read(page: {
    readonly id: string;
    readonly text: string;
    readonly font: string;
    readonly dpi: number;
  }): Promise<PageReading>;
  /** Removes whatever the engine wrote, also when `open` or `read` failed. */
  close(): Promise<void>;
}

/** The clock and the machine, which only a run records. */
export interface Surroundings {
  /** A monotonic reading in milliseconds. */
  now(): number;
  /** The wall clock as an ISO 8601 string. */
  startedAt(): string;
  environment(): Run["environment"];
}
