// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The baseline (docs/reference/gate.md): the recall a report recorded, overall and by type, and what a
// later report or baseline is compared with. It holds numbers and names, never values.

import { byName } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import { isObject, parseJson } from "./json.js";
import { RECORDED_REPORT_FORMATS } from "./report.js";
import { tenThousandths } from "./statistics.js";

/** The baseline format this version reads and writes. */
export const BASELINE_FORMAT = 1;

/** Where a baseline is written when neither `--out` nor the config names a file. */
export const DEFAULT_BASELINE_FILE = ".redact-bench-baseline.json";

/** The recall a report recorded, to compare later reports with. */
export interface Baseline {
  readonly format: number;
  readonly corpus: { readonly name: string; readonly digest: string };
  /** The scope of the report it was recorded from, sorted by name. */
  readonly scope: { readonly types: readonly string[] };
  /** Recorded for the reader. It is never checked. */
  readonly redactor: string;
  readonly recall: { readonly all: number; readonly byType: Readonly<Record<string, number>> };
}

/** The part of a report a baseline is recorded from and compared with. */
export interface Recorded {
  readonly corpus: { readonly name: string; readonly digest: string };
  readonly scope: { readonly types: readonly string[] };
  readonly summary: { readonly recall: number | null };
  readonly byType: Readonly<Record<string, { readonly recall: number | null }>>;
}

/** What `redact-bench baseline` needs of a `report.json`. */
export interface RecordedReport extends Recorded {
  readonly redactor: { readonly name: string };
}

/** One recorded number beside the number it is compared with. */
export interface BaselineChange {
  /** `recall`, or `recall.byType.<TYPE>`. */
  readonly check: string;
  readonly recorded: number;
  /** `null` when the other side has no such number. */
  readonly actual: number | null;
}

function refuse(message: string): RedactBenchError {
  return new RedactBenchError("baseline", message);
}

/** The baseline a report records. Throws when the report has no recall to record. */
export function baselineOf(report: RecordedReport): Baseline {
  const { recall } = report.summary;
  if (recall === null) {
    throw refuse(
      "The report has no entity in scope, so there is no recall to record; score a corpus that has entities.",
    );
  }
  const byType: Record<string, number> = {};
  for (const type of [...report.scope.types].sort(byName)) {
    const value = report.byType[type]?.recall;
    if (typeof value === "number") byType[type] = value;
  }
  return {
    format: BASELINE_FORMAT,
    corpus: { name: report.corpus.name, digest: report.corpus.digest },
    scope: { types: [...report.scope.types].sort(byName) },
    redactor: report.redactor.name,
    recall: { all: recall, byType },
  };
}

/** The text of a baseline file: keys in the order of docs/reference/gate.md, two spaces, LF. */
export function serializeBaseline(baseline: Baseline): string {
  const ordered = {
    format: baseline.format,
    corpus: { name: baseline.corpus.name, digest: baseline.corpus.digest },
    scope: { types: [...baseline.scope.types] },
    redactor: baseline.redactor,
    recall: {
      all: baseline.recall.all,
      byType: Object.fromEntries(
        Object.keys(baseline.recall.byType)
          .sort(byName)
          .map((type) => [type, baseline.recall.byType[type]]),
      ),
    },
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

function isRatio(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * Reads a baseline file. Throws a `baseline` error that names the file, what is wrong
 * with it, and how to record it again.
 */
export function parseBaseline(text: string, path: string): Baseline {
  const bad = (what: string) =>
    refuse(
      `${path} is not a baseline this version reads: ${what}; record it again with "redact-bench baseline --report <report.json> --allow-regression".`,
    );
  const parsed = parseJson(text);
  if (parsed === undefined || !isObject(parsed.value)) throw bad("it is not a JSON object");
  const { format, corpus, scope, redactor, recall } = parsed.value;
  if (format !== BASELINE_FORMAT) {
    throw bad(`its "format" is ${JSON.stringify(format)}, and must be ${BASELINE_FORMAT}`);
  }
  if (
    !isObject(corpus) ||
    typeof corpus.name !== "string" ||
    typeof corpus.digest !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(corpus.digest)
  ) {
    throw bad('its "corpus" must hold a "name" and a "digest" of sha256: and 64 hex digits');
  }
  const types = isObject(scope) ? scope.types : undefined;
  if (!Array.isArray(types) || !types.every((type) => typeof type === "string" && type !== "")) {
    throw bad('its "scope" must hold "types", a list of type names');
  }
  if (typeof redactor !== "string") throw bad('its "redactor" must be a name');
  if (!isObject(recall) || !isRatio(recall.all) || !isObject(recall.byType)) {
    throw bad('its "recall" must hold "all", a number from 0 to 1, and "byType"');
  }
  const byType: Record<string, number> = {};
  for (const [type, value] of Object.entries(recall.byType)) {
    if (!isRatio(value))
      throw bad(`its recall for the type "${type}" must be a number from 0 to 1`);
    if (!types.includes(type)) {
      throw bad(`it records recall for the type "${type}", which is not in its scope`);
    }
    byType[type] = value;
  }
  return {
    format,
    corpus: { name: corpus.name, digest: corpus.digest },
    scope: { types: (types as string[]).slice().sort(byName) },
    redactor,
    recall: { all: recall.all, byType },
  };
}

function isRecall(value: unknown): value is number | null {
  return value === null || isRatio(value);
}

/**
 * Reads the part of a `report.json` that a baseline records. Throws an `invalid-report`
 * error that names the file and what is wrong with it.
 */
export function parseRecordedReport(text: string, path: string): RecordedReport {
  const bad = (what: string) =>
    new RedactBenchError(
      "invalid-report",
      `${path} is not a report this version reads: ${what}; write it again with "redact-bench score --out DIR" or "redact-bench bench".`,
    );
  const parsed = parseJson(text);
  if (parsed === undefined || !isObject(parsed.value)) throw bad("it is not a JSON object");
  const { format, corpus, scope, redactor, summary, byType } = parsed.value;
  if (typeof format !== "number" || !RECORDED_REPORT_FORMATS.includes(format)) {
    throw bad(
      `its "format" is ${JSON.stringify(format)}, and must be ${RECORDED_REPORT_FORMATS.join(" or ")}`,
    );
  }
  if (
    !isObject(corpus) ||
    typeof corpus.name !== "string" ||
    typeof corpus.digest !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(corpus.digest)
  ) {
    throw bad('its "corpus" must hold a "name" and a "digest" of sha256: and 64 hex digits');
  }
  const types = isObject(scope) ? scope.types : undefined;
  if (!Array.isArray(types) || !types.every((type) => typeof type === "string")) {
    throw bad('its "scope" must hold "types", a list of type names');
  }
  if (!isObject(redactor) || typeof redactor.name !== "string") {
    throw bad('its "redactor" must hold a "name"');
  }
  if (!isObject(summary) || !isRecall(summary.recall)) {
    throw bad('its "summary" must hold "recall", a number from 0 to 1 or null');
  }
  if (!isObject(byType)) throw bad('its "byType" must be an object');
  const rows: Record<string, { recall: number | null }> = {};
  for (const type of types as string[]) {
    const row = byType[type];
    if (!isObject(row) || !isRecall(row.recall)) {
      throw bad(`its "byType" must hold the recall of the type "${type}", which is in its scope`);
    }
    rows[type] = { recall: row.recall };
  }
  return {
    corpus: { name: corpus.name, digest: corpus.digest },
    scope: { types: types as string[] },
    redactor: { name: redactor.name },
    summary: { recall: summary.recall },
    byType: rows,
  };
}

function short(digest: string): string {
  return digest.slice(0, "sha256:".length + 8);
}

/**
 * Why a baseline cannot be compared with a report or with another baseline: it was
 * recorded on another corpus digest or with another scope. `undefined` when it can.
 */
export function incomparable(
  baseline: Baseline,
  other: { readonly corpus: { readonly digest: string }; readonly scope: Recorded["scope"] },
): string | undefined {
  if (baseline.corpus.digest !== other.corpus.digest) {
    return `it was recorded on a corpus with digest ${short(baseline.corpus.digest)}, and the report is on ${short(other.corpus.digest)}`;
  }
  const recorded = [...baseline.scope.types].sort(byName).join(", ");
  const scored = [...other.scope.types].sort(byName).join(", ");
  return recorded === scored
    ? undefined
    : `it was recorded with the scope ${recorded === "" ? "of no types" : recorded}, and the report has the scope ${scored === "" ? "of no types" : scored}`;
}

/** Throws a `baseline` error, which says to record it again, when the two cannot be compared. */
export function assertComparable(
  baseline: Baseline,
  other: Parameters<typeof incomparable>[1],
): void {
  const reason = incomparable(baseline, other);
  if (reason !== undefined) {
    throw refuse(
      `The baseline cannot be compared with this report: ${reason}; record it again with "redact-bench baseline --report <report.json> --allow-regression".`,
    );
  }
}

/** Every number a baseline records, beside the same number of a report. */
export function baselineChanges(baseline: Baseline, report: Recorded): BaselineChange[] {
  return [
    { check: "recall", recorded: baseline.recall.all, actual: report.summary.recall },
    ...Object.keys(baseline.recall.byType)
      .sort(byName)
      .map((type) => ({
        check: `recall.byType.${type}`,
        recorded: baseline.recall.byType[type] ?? 0,
        actual: report.byType[type]?.recall ?? null,
      })),
  ];
}

/** The numbers of a report that are below what the baseline recorded: what would go down. */
export function regressions(baseline: Baseline, report: Recorded): BaselineChange[] {
  return baselineChanges(baseline, report).filter(
    ({ recorded, actual }) => actual === null || tenThousandths(actual) < tenThousandths(recorded),
  );
}

/** The numbers of a report that are above what the baseline recorded. */
export function improvements(baseline: Baseline, report: Recorded): BaselineChange[] {
  return baselineChanges(baseline, report).filter(
    ({ recorded, actual }) => actual !== null && tenThousandths(actual) > tenThousandths(recorded),
  );
}
