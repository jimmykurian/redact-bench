// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// `--format text` (SPEC 10.3): `key: value` lines, one fact per line, no table drawing.
// Status is a word, and nothing depends on color or position.

import type { GateFailure, PairCounts, Report, Row } from "../domain/report.js";
import { tenThousandths } from "../domain/statistics.js";

const NONE = "none";

/** A ratio as a percentage with one decimal, or the word `none` for a null ratio. */
export function percent(value: number | null): string {
  if (value === null) return NONE;
  const tenths = Math.round(tenThousandths(value) / 10);
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

function interval(row: Row): string {
  return row.recallInterval === null
    ? NONE
    : `${percent(row.recallInterval[0])} to ${percent(row.recallInterval[1])}`;
}

function options(values: Readonly<Record<string, unknown>>): string {
  const entries = Object.entries(values);
  if (entries.length === 0) return NONE;
  return entries
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(", ");
}

function breakdown(row: Row): string {
  return `entities ${row.entities}; recall ${percent(row.recall)}; 95% interval ${interval(row)}; partial ${row.partial}; missed ${row.missed}`;
}

function noise(row: Row & PairCounts): string {
  return `entities ${row.entities}; recall ${percent(row.recall)}; caught when clean ${row.cleanRedacted} of ${row.paired}; lost to noise ${row.lost} (${percent(row.lostRate)})`;
}

function failure({ check, required, actual }: GateFailure): string {
  const show = (value: number | null) =>
    check === "errors" ? String(value ?? NONE) : percent(value);
  return `gate ${check}: FAIL; required ${show(required)}, actual ${show(actual)}`;
}

/** The report as plain text lines, ending with a newline. */
export function renderText(report: Report): string {
  const { summary, redactor, corpus } = report;
  const lines = [
    `verdict: ${report.gate.passed ? "PASS" : "FAIL"}`,
    `redactor: ${redactor.name}${redactor.version === null ? "" : ` ${redactor.version}`}`,
    `options: ${options(redactor.options)}`,
    `corpus: ${corpus.name}`,
    `documents: ${corpus.documents}`,
    `digest: ${corpus.digest.slice(0, "sha256:".length + 8)}`,
    `types: ${report.scope.types.length === 0 ? NONE : report.scope.types.join(", ")}`,
    `recall: ${percent(summary.recall)} (${summary.redacted} of ${summary.entities}; 95% interval ${interval(summary)})`,
    `partially redacted: ${summary.partial}`,
    `missed: ${summary.missed}`,
    `documents with a leak: ${summary.leakingDocuments} of ${summary.documents}`,
    `precision: ${percent(summary.precision)}`,
    `over-redaction: ${percent(summary.overRedaction)} of other text`,
    `decoys redacted: ${summary.decoyHits} of ${summary.decoys}`,
    `errors: ${summary.errors}`,
    ...Object.entries(report.byType).map(([type, row]) => `type ${type}: ${breakdown(row)}`),
    ...Object.entries(report.byNoise).map(([name, row]) => `noise ${name}: ${noise(row)}`),
    `gate: ${report.gate.passed ? "PASS" : "FAIL"}`,
    ...report.gate.failures.map(failure),
  ];
  return `${lines.join("\n")}\n`;
}
