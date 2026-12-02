// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

/** The codes a redact-bench error can carry. The CLI maps each one to an exit code. */
export const ERROR_CODES = ["usage", "not-implemented"] as const;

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
