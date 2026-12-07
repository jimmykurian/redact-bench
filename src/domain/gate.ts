// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The gate (docs/reference/gate.md): the pass or fail rule over a report, and over a baseline when one
// is set. Every comparison is in whole ten-thousandths, the precision a report holds.

import { assertComparable, type Baseline, baselineChanges } from "./baseline.js";
import { byName } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import type { GateFailure, GateResult, Report } from "./report.js";
import { round4, tenThousandths } from "./statistics.js";

/** The thresholds a report must meet. */
export interface GateConfig {
  readonly recall?: {
    readonly min?: number;
    /** The least recall of one type. Naming a type with no entity in scope is an error. */
    readonly byType?: Readonly<Record<string, number>>;
  };
  readonly precision?: { readonly min?: number };
  readonly overRedaction?: { readonly max?: number };
  readonly decoyHitRate?: { readonly max?: number };
  /** How many errored documents are allowed. Defaults to 0, even with no other check. */
  readonly maxErrors?: number;
  /** The path of the baseline file. The baseline it holds is handed to {@link evaluateGate}. */
  readonly baseline?: string;
  /** How far below its baseline a recall may fall. Defaults to 0. */
  readonly tolerance?: number;
}

/** The part of a report the gate reads. */
export type Scored = Pick<Report, "corpus" | "scope" | "summary" | "byType">;

/** The errors allowed when the gate does not say. */
export const DEFAULT_MAX_ERRORS = 0;

// A threshold on a metric that is null fails. A ratio always passes a threshold equal to
// itself, because both sides are rounded first.
function below(check: string, actual: number | null, min: number | undefined): GateFailure[] {
  if (min === undefined) return [];
  if (actual !== null && tenThousandths(actual) >= tenThousandths(min)) return [];
  return [{ check, required: round4(min), actual }];
}

function above(check: string, actual: number | null, max: number | undefined): GateFailure[] {
  if (max === undefined) return [];
  if (actual !== null && tenThousandths(actual) <= tenThousandths(max)) return [];
  return [{ check, required: round4(max), actual }];
}

function byType(report: Scored, thresholds: Readonly<Record<string, number>>): GateFailure[] {
  return Object.keys(thresholds)
    .sort(byName)
    .flatMap((type) => {
      const row = report.byType[type];
      if (row === undefined || row.entities === 0) {
        const scope = report.scope.types;
        throw new RedactBenchError(
          "config",
          `The gate has a recall threshold for the type "${type}", and no entity in scope has that type; remove it from the gate or add the type to the scope, which is ${scope.length === 0 ? "empty" : scope.join(", ")}.`,
        );
      }
      return below(`recall.byType.${type}`, row.recall, thresholds[type]);
    });
}

function againstBaseline(report: Scored, baseline: Baseline, tolerance: number): GateFailure[] {
  assertComparable(baseline, report);
  const allowed = tenThousandths(tolerance);
  return baselineChanges(baseline, report).flatMap(({ check, recorded, actual }) => {
    const required = Math.max(0, tenThousandths(recorded) - allowed);
    if (actual !== null && tenThousandths(actual) >= required) return [];
    return [{ check: `baseline.${check}`, required: round4(required / 1e4), actual }];
  });
}

/**
 * Evaluates the gate on a report, and against a baseline when one is given. The errors
 * check applies even to an empty gate. Throws a `config` error for a per-type threshold
 * on a type with no entity in scope, and a `baseline` error for a baseline recorded on
 * another corpus digest or with another scope.
 */
export function evaluateGate(
  report: Scored,
  gate: GateConfig = {},
  baseline?: Baseline,
): GateResult {
  const { summary } = report;
  const maxErrors = gate.maxErrors ?? DEFAULT_MAX_ERRORS;
  const failures = [
    ...below("recall", summary.recall, gate.recall?.min),
    ...byType(report, gate.recall?.byType ?? {}),
    ...below("precision", summary.precision, gate.precision?.min),
    ...above("overRedaction", summary.overRedaction, gate.overRedaction?.max),
    ...above("decoyHitRate", summary.decoyHitRate, gate.decoyHitRate?.max),
    ...(summary.errors > maxErrors
      ? [{ check: "errors", required: maxErrors, actual: summary.errors }]
      : []),
    ...(baseline === undefined ? [] : againstBaseline(report, baseline, gate.tolerance ?? 0)),
  ];
  return { passed: failures.length === 0, failures };
}
