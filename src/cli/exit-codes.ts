// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { type ErrorCode, RedactBenchError } from "../domain/errors.js";

/** The command did its job, and the gate, if any, passed. */
export const EXIT_OK = 0;
/** Scored and the gate failed; `baseline` refused a regression; `doctor` found a problem. */
export const EXIT_FAILED = 1;
/** No score was possible: a usage or config error, an invalid corpus, a redactor that would not start. */
export const EXIT_NO_SCORE = 2;

// The one place an error code becomes an exit code (SPEC 12).
const EXIT_BY_CODE: Record<ErrorCode, number> = {
  usage: EXIT_NO_SCORE,
  "not-implemented": EXIT_NO_SCORE,
  io: EXIT_NO_SCORE,
  "invalid-corpus": EXIT_NO_SCORE,
  "invalid-run": EXIT_NO_SCORE,
  "run-mismatch": EXIT_NO_SCORE,
  "redactor-failed": EXIT_NO_SCORE,
  "missing-peer": EXIT_NO_SCORE,
  config: EXIT_NO_SCORE,
  baseline: EXIT_NO_SCORE,
  "invalid-report": EXIT_NO_SCORE,
};

/** The exit code for an error. Anything that is not a redact-bench error means no score was possible. */
export function exitCodeFor(error: unknown): number {
  return error instanceof RedactBenchError ? EXIT_BY_CODE[error.code] : EXIT_NO_SCORE;
}
