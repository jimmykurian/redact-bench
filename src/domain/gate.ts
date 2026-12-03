// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The gate (SPEC 11): the pass or fail rule over a report's summary.

import type { GateFailure, GateResult, Summary } from "./report.js";
import { round4, tenThousandths } from "./statistics.js";

/** The thresholds a report must meet. */
export interface GateConfig {
  readonly recall?: { readonly min?: number };
  readonly precision?: { readonly min?: number };
  /** How many errored documents are allowed. Defaults to 0, even with no other check. */
  readonly maxErrors?: number;
}

/** The errors allowed when the gate does not say. */
export const DEFAULT_MAX_ERRORS = 0;

function below(check: string, actual: number | null, min: number | undefined): GateFailure[] {
  if (min === undefined) return [];
  // Compared as whole ten-thousandths, so a ratio always passes a threshold equal to itself.
  // A threshold on a metric that is null fails.
  if (actual !== null && tenThousandths(actual) >= tenThousandths(min)) return [];
  return [{ check, required: round4(min), actual }];
}

/** Evaluates the gate on a report. The errors check applies even to an empty gate. */
export function evaluateGate(
  report: { readonly summary: Summary },
  gate: GateConfig = {},
): GateResult {
  const { summary } = report;
  const maxErrors = gate.maxErrors ?? DEFAULT_MAX_ERRORS;
  const failures = [
    ...below("recall", summary.recall, gate.recall?.min),
    ...below("precision", summary.precision, gate.precision?.min),
    ...(summary.errors > maxErrors
      ? [{ check: "errors", required: maxErrors, actual: summary.errors }]
      : []),
  ];
  return { passed: failures.length === 0, failures };
}
