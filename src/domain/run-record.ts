// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Builds a run from what a redactor answered, and writes the two files of a run
// directory (docs/reference/reports.md). The clock readings are handed in; nothing here reads a clock.

import type { ResultMode } from "./redactor.js";
import { type Prediction, type RedactorKind, RUN_FORMAT, type Run, type RunMode } from "./run.js";
import type { OffsetUnit } from "./text.js";

/** What one document ended in, and how long the redactor took. */
export interface DocumentRecord {
  readonly prediction: Prediction;
  /** The mode the result came in; absent for an error that had no result. */
  readonly mode?: ResultMode;
  readonly ms: number;
}

/** Everything a run records besides its documents. */
export interface RunHeader {
  readonly corpus: { readonly name: string; readonly digest: string };
  readonly redactor: {
    readonly name: string;
    readonly version: string | null;
    readonly kind: RedactorKind;
    readonly options: Readonly<Record<string, unknown>>;
    readonly offsets: OffsetUnit;
  };
  readonly environment: Run["environment"];
  readonly startedAt: string;
  readonly totalMs: number;
  /** How many copies of the redactor ran at once. One when absent. */
  readonly concurrency?: number;
}

function milliseconds(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** The nearest-rank percentile of some durations: 0 when there are none. */
export function percentile(values: readonly number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(fraction * sorted.length));
  return sorted[rank - 1] ?? 0;
}

/**
 * The mode a run's results came in (docs/reference/reports.md). One result aligned by the
 * diff makes it `diff`, whatever the others are: its spans are estimates.
 */
export function runMode(modes: readonly ResultMode[]): RunMode {
  const [first] = modes;
  if (first === undefined) return "none";
  if (modes.includes("diff")) return "diff";
  return modes.every((mode) => mode === first) ? first : "mixed";
}

/** Puts a header and the records of every document, in corpus order, into a run. */
export function buildRun(header: RunHeader, records: readonly DocumentRecord[]): Run {
  const modes = records.flatMap((record) =>
    "error" in record.prediction || record.mode === undefined ? [] : [record.mode],
  );
  const durations = records.map((record) => record.ms);
  return {
    format: RUN_FORMAT,
    corpus: header.corpus,
    redactor: { ...header.redactor, mode: runMode(modes) },
    documents: records.length,
    errors: records.filter((record) => "error" in record.prediction).length,
    timing: {
      totalMs: milliseconds(header.totalMs),
      p50Ms: milliseconds(percentile(durations, 0.5)),
      p95Ms: milliseconds(percentile(durations, 0.95)),
    },
    ...(header.concurrency === undefined || header.concurrency === 1
      ? {}
      : { concurrency: header.concurrency }),
    environment: header.environment,
    startedAt: header.startedAt,
    predictions: records.map((record) => record.prediction),
  };
}

/** The text of `run.json`: keys in the order of docs/reference/reports.md, two spaces, LF. */
export function serializeRun(run: Run): string {
  const { name, version, kind, options, offsets, mode } = run.redactor;
  const ordered = {
    format: run.format,
    corpus: { name: run.corpus.name, digest: run.corpus.digest },
    redactor: { name, version, kind, options, offsets, mode },
    documents: run.documents,
    errors: run.errors,
    timing: {
      totalMs: run.timing.totalMs,
      p50Ms: run.timing.p50Ms,
      p95Ms: run.timing.p95Ms,
    },
    ...(run.concurrency === undefined ? {} : { concurrency: run.concurrency }),
    environment: {
      node: run.environment.node,
      platform: run.environment.platform,
      arch: run.environment.arch,
    },
    startedAt: run.startedAt,
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** The text of `predictions.jsonl`: one line per document, in corpus order, LF. */
export function serializePredictions(predictions: readonly Prediction[]): string {
  return predictions
    .map((prediction) => {
      if ("error" in prediction) {
        return JSON.stringify({
          id: prediction.id,
          error: prediction.error,
          message: prediction.message,
        });
      }
      const spans = prediction.spans.map(({ start, end, label }) => ({
        start,
        end,
        ...(label === undefined ? {} : { label }),
      }));
      return JSON.stringify({ id: prediction.id, spans });
    })
    .map((line) => `${line}\n`)
    .join("");
}
