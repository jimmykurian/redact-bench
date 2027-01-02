// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { RedactBenchError } from "../domain/errors.js";
import { parseRun, type Run } from "../domain/run.js";
import type { RunFiles } from "./ports.js";

/** Reads a run from its two files (docs/reference/reports.md). Throws an `invalid-run` error on a bad one. */
export function runFromFiles(files: RunFiles): Run {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    return parseRun({
      run: decoder.decode(files.run),
      predictions: decoder.decode(files.predictions),
    });
  } catch (error) {
    if (error instanceof RedactBenchError) throw error;
    throw new RedactBenchError(
      "invalid-run",
      "The run directory holds a file that is not valid UTF-8; run the redactor again.",
    );
  }
}
