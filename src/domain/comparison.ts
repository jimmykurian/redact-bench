// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// compare (docs/reference/reports.md): several reports on one corpus as one leaderboard. It holds names
// and numbers, never text or values.

import { byName, type DefaultNoiseModel, NOISE_MODELS, type NoiseModel } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import type { PairCounts, Report } from "./report.js";

/** The comparison format this version writes. */
export const COMPARISON_FORMAT = 1;

/** One redactor's line of the leaderboard. */
export interface ComparisonRow {
  readonly redactor: Report["redactor"];
  readonly recall: number | null;
  readonly recallInterval: readonly [number, number] | null;
  readonly recallClean: number | null;
  readonly recallNoisy: number | null;
  /** What noise did to the entities this redactor caught when clean. */
  readonly lostToNoise: PairCounts;
  readonly leakingDocuments: number;
  readonly precision: number | null;
  readonly overRedaction: number | null;
  readonly errors: number;
}

/** Several reports on one corpus and one scope, best recall first. */
export interface Comparison {
  readonly format: number;
  readonly corpus: Report["corpus"];
  readonly scope: Report["scope"];
  /** Sorted by recall, then precision, then name. */
  readonly rows: readonly ComparisonRow[];
  /** Recall by type: one value per row, in the order of `rows`. */
  readonly byType: Readonly<Record<string, readonly (number | null)[]>>;
  /**
   * Recall by noise model, `none` first: one value per row, in the order of `rows`. It has
   * the models that the reports have.
   */
  readonly byNoise: Readonly<
    Record<"none" | DefaultNoiseModel, readonly (number | null)[]> &
      Partial<Record<NoiseModel, readonly (number | null)[]>>
  >;
}

// Higher first; a ratio that does not exist comes last.
function descending(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function mismatch(message: string): RedactBenchError {
  return new RedactBenchError("run-mismatch", message);
}

/**
 * Puts reports into one leaderboard, sorted by recall, then precision, then name. Throws
 * a `run-mismatch` error when the reports are not all on the same corpus digest and scope,
 * and a `usage` error when there are none.
 */
export function compareReports(reports: readonly Report[]): Comparison {
  const [first] = reports;
  if (first === undefined) {
    throw new RedactBenchError("usage", "There is no report to compare; give at least one.");
  }
  const scope = first.scope.types.join(", ");
  for (const report of reports) {
    if (report.corpus.digest !== first.corpus.digest) {
      throw mismatch(
        `The reports are not on one corpus: "${first.redactor.name}" was scored on digest ${first.corpus.digest.slice(0, 15)} and "${report.redactor.name}" on ${report.corpus.digest.slice(0, 15)}; run every redactor on the same corpus.`,
      );
    }
    if (report.scope.types.join(", ") !== scope) {
      throw mismatch(
        `The reports do not share a scope: "${first.redactor.name}" was scored on ${scope === "" ? "no types" : scope} and "${report.redactor.name}" on ${report.scope.types.join(", ") || "no types"}; score every run with the same types.`,
      );
    }
  }
  const sorted = [...reports].sort(
    (a, b) =>
      descending(a.summary.recall, b.summary.recall) ||
      descending(a.summary.precision, b.summary.precision) ||
      byName(a.redactor.name, b.redactor.name) ||
      byName(JSON.stringify(a.redactor), JSON.stringify(b.redactor)),
  );
  const noiseRows = (["none", ...NOISE_MODELS] as const).filter((name) =>
    sorted.some((report) => report.byNoise[name] !== undefined),
  );
  return {
    format: COMPARISON_FORMAT,
    corpus: first.corpus,
    scope: first.scope,
    rows: sorted.map((report) => ({
      redactor: report.redactor,
      recall: report.summary.recall,
      recallInterval: report.summary.recallInterval,
      recallClean: report.byVariant.clean.recall,
      recallNoisy: report.byVariant.noisy.recall,
      lostToNoise: report.pairs,
      leakingDocuments: report.summary.leakingDocuments,
      precision: report.summary.precision,
      overRedaction: report.summary.overRedaction,
      errors: report.summary.errors,
    })),
    byType: Object.fromEntries(
      first.scope.types.map((type) => [
        type,
        sorted.map((report) => report.byType[type]?.recall ?? null),
      ]),
    ),
    byNoise: Object.fromEntries(
      noiseRows.map((name) => [name, sorted.map((report) => report.byNoise[name]?.recall ?? null)]),
    ) as unknown as Comparison["byNoise"],
  };
}
