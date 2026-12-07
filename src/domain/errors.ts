// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { ValidationIssue } from "./corpus.js";

/** The codes a redact-bench error can carry. The CLI maps each one to an exit code. */
export const ERROR_CODES = [
  "usage",
  "io",
  "invalid-corpus",
  "invalid-run",
  "run-mismatch",
  "redactor-failed",
  "missing-peer",
  "config",
  "baseline",
  "invalid-report",
] as const;

/** One of the codes in {@link ERROR_CODES}. */
export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * An error redact-bench raises on purpose. The message is a sentence that names what
 * failed and what to do about it, and never contains document text or entity values.
 */
export class RedactBenchError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "RedactBenchError";
    this.code = code;
  }
}

/** A corpus that breaks the rules of docs/reference/corpus-format.md. It carries every issue, not only the first. */
export class CorpusValidationError extends RedactBenchError {
  readonly issues: readonly ValidationIssue[];

  constructor(issues: readonly ValidationIssue[]) {
    const [first] = issues;
    const more = issues.length > 1 ? ` (and ${issues.length - 1} more)` : "";
    super("invalid-corpus", `${first?.message ?? "The corpus is not valid."}${more}`);
    this.name = "CorpusValidationError";
    this.issues = issues;
  }
}
