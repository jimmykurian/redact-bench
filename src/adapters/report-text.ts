// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// `--format text` (docs/reference/reports.md): `key: value` lines, one fact per line, no table drawing.
// Status is a word, and nothing depends on color or position.

import type { GateFailure, LabelCounts, PairCounts, Report, Row } from "../domain/report.js";
import { interval, NONE, optionPairs, percent, shortDigest, verdict } from "./format.js";

/** How one failed check reads: counts for `errors`, percentages for everything else. */
export function failureWords({ check, required, actual }: GateFailure): string {
  const show = (value: number | null) =>
    check === "errors" ? String(value ?? NONE) : percent(value);
  return `required ${show(required)}, actual ${show(actual)}`;
}

/** Label agreement and the counts it is a share of, such as `50.0% (1 of 2)`, with `more` inside the brackets. */
export function agreementOf(labels: LabelCounts, more = ""): string {
  return `${percent(labels.agreement)} (${labels.right} of ${labels.right + labels.wrong}${more})`;
}

function breakdown(row: Row & { readonly labels: LabelCounts }): string {
  return `entities ${row.entities}; recall ${percent(row.recall)}; 95% interval ${interval(row)}; partial ${row.partial}; missed ${row.missed}; label agreement ${agreementOf(row.labels)}`;
}

function noise(row: Row & PairCounts): string {
  return `entities ${row.entities}; recall ${percent(row.recall)}; caught when clean ${row.cleanRedacted} of ${row.paired}; lost to noise ${row.lost} (${percent(row.lostRate)})`;
}

function failure(failed: GateFailure): string {
  return `gate ${failed.check}: FAIL; ${failureWords(failed)}`;
}

/** The report as plain text lines, ending with a newline. */
export function renderText(report: Report): string {
  const { summary, redactor, corpus } = report;
  const lines = [
    `verdict: ${verdict(report.gate.passed)}`,
    `redactor: ${redactor.name}${redactor.version === null ? "" : ` ${redactor.version}`}`,
    `options: ${optionPairs(redactor.options).join(", ") || NONE}`,
    `corpus: ${corpus.name}`,
    `documents: ${corpus.documents}`,
    `digest: ${shortDigest(corpus.digest)}`,
    `types: ${report.scope.types.length === 0 ? NONE : report.scope.types.join(", ")}`,
    `recall: ${percent(summary.recall)} (${summary.redacted} of ${summary.entities}; 95% interval ${interval(summary)})`,
    `partially redacted: ${summary.partial}`,
    `missed: ${summary.missed}`,
    `documents with a leak: ${summary.leakingDocuments} of ${summary.documents}`,
    `precision: ${percent(summary.precision)}`,
    `over-redaction: ${percent(summary.overRedaction)} of other text`,
    `decoys redacted: ${summary.decoyHits} of ${summary.decoys}`,
    `errors: ${summary.errors}`,
    `label map: ${report.labels.map}`,
    `label agreement: ${agreementOf(report.labels, " found entities with a known label")}`,
    `found with no known label: ${report.labels.unlabeled}`,
    `spans with an unknown label: ${report.labels.unknownSpans}`,
    ...Object.entries(report.byType).map(([type, row]) => `type ${type}: ${breakdown(row)}`),
    ...Object.entries(report.byNoise).map(([name, row]) => `noise ${name}: ${noise(row)}`),
    `gate: ${verdict(report.gate.passed)}`,
    ...report.gate.failures.map(failure),
  ];
  return `${lines.join("\n")}\n`;
}
