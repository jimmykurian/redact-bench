// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { RedactBenchError } from "../../domain/errors.js";

/** The options a redactor was given: `--opt key=value` pairs, or the object of the API. */
export type RedactorOptions = Readonly<Record<string, unknown>>;

/** Rejects an option the redactor does not list (docs/reference/redactors.md). */
export function checkOptions(
  redactor: string,
  options: RedactorOptions,
  allowed: readonly string[],
): void {
  for (const key of Object.keys(options)) {
    if (allowed.includes(key)) continue;
    const list =
      allowed.length === 0 ? "it takes no options" : `its options are: ${allowed.join(", ")}`;
    throw new RedactBenchError(
      "usage",
      `The redactor "${redactor}" has no option "${key}"; ${list}.`,
    );
  }
}

/** Rejects an option whose value has the wrong type. */
export function wrongOption(redactor: string, key: string, expected: string): RedactBenchError {
  return new RedactBenchError(
    "usage",
    `The option "${key}" of the redactor "${redactor}" must be ${expected}.`,
  );
}
