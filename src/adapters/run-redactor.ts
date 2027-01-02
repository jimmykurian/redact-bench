// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { runCorpus } from "../app/run-corpus.js";
import { DEFAULT_STARTUP_TIMEOUT_S, DEFAULT_TIMEOUT_S, superviseObject } from "../app/session.js";
import type { Corpus } from "../domain/corpus.js";
import type { Redactor } from "../domain/redactor.js";
import type { Run } from "../domain/run.js";
import { systemSurroundings } from "./surroundings.js";

/** How {@link runRedactor} runs a redactor. */
export interface RunOptions {
  /** Seconds one document may take when `redact` returns a promise. 30 when absent. */
  readonly timeout?: number;
  /** Seconds `init` may take when it returns a promise. 120 when absent. */
  readonly startupTimeout?: number;
  /** The options the redactor was built with, recorded in the run as they are. */
  readonly options?: Readonly<Record<string, unknown>>;
}

/**
 * Runs a redactor over every document of a corpus, one at a time, and returns the run:
 * one prediction per document in code point spans, or the error the document ended in.
 *
 * The redactor is a live object, so it is called in the caller's thread. The timeout
 * bounds a result that arrives as a promise; a synchronous `redact` that never returns
 * cannot be interrupted here. The `redact-bench` command runs redactors in a worker
 * thread, where it can be.
 */
export async function runRedactor(
  corpus: Corpus,
  redactor: Redactor,
  options: RunOptions = {},
): Promise<Run> {
  const session = await superviseObject(redactor, {
    timeoutMs: (options.timeout ?? DEFAULT_TIMEOUT_S) * 1000,
    startupTimeoutMs: (options.startupTimeout ?? DEFAULT_STARTUP_TIMEOUT_S) * 1000,
  });
  try {
    return await runCorpus(
      corpus,
      [session],
      { kind: "adapter", options: options.options ?? {} },
      systemSurroundings,
    );
  } finally {
    await session.close();
  }
}
