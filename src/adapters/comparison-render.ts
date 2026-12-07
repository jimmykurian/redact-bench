// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The leaderboard of `compare` (docs/reference/reports.md) as text, markdown and JSON. Every format holds
// the same rows in the same order: recall, then precision, then name.

import type { Comparison, ComparisonRow } from "../domain/comparison.js";
import {
  code,
  NONE,
  percent,
  redactorMarkdown,
  redactorWords,
  shortDigest,
  table,
} from "./format.js";

function recall(row: ComparisonRow): string {
  return row.recallInterval === null
    ? percent(row.recall)
    : `${percent(row.recall)} (95% interval ${percent(row.recallInterval[0])} to ${percent(row.recallInterval[1])})`;
}

function lost(row: ComparisonRow): string {
  const { lost: count, cleanRedacted, lostRate } = row.lostToNoise;
  return `${count} of ${cleanRedacted} (${percent(lostRate)})`;
}

/** The comparison as `key: value` lines, ending with a newline. */
export function renderComparisonText(comparison: Comparison): string {
  const { corpus, scope, rows } = comparison;
  const names = rows.map((row) => redactorWords(row.redactor));
  const beside = (values: readonly (number | null)[]) =>
    values.map((value, index) => `${names[index] ?? ""} ${percent(value)}`).join("; ");
  const lines = [
    `corpus: ${corpus.name}`,
    `documents: ${corpus.documents}`,
    `digest: ${shortDigest(corpus.digest)}`,
    `types: ${scope.types.length === 0 ? NONE : scope.types.join(", ")}`,
    `redactors: ${rows.length}`,
    ...rows.map(
      (row, index) =>
        `rank ${index + 1}: ${names[index] ?? ""}; recall ${recall(row)}; recall clean ${percent(row.recallClean)}; recall noisy ${percent(row.recallNoisy)}; lost to noise ${lost(row)}; documents with a leak ${row.leakingDocuments} of ${corpus.documents}; precision ${percent(row.precision)}; over-redaction ${percent(row.overRedaction)}; errors ${row.errors}`,
    ),
    ...Object.entries(comparison.byType).map(([type, values]) => `type ${type}: ${beside(values)}`),
    ...Object.entries(comparison.byNoise).map(
      ([name, values]) => `noise ${name}: ${beside(values)}`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}

/** The comparison as markdown tables, ending with a newline. */
export function renderComparisonMarkdown(comparison: Comparison): string {
  const { corpus, rows } = comparison;
  const names = rows.map((row) => redactorMarkdown(row.redactor));
  const lines = [
    "## redact-bench: comparison",
    "",
    `${rows.length} ${rows.length === 1 ? "redactor" : "redactors"} on ${code(corpus.name)}`,
    `(${corpus.documents} ${corpus.documents === 1 ? "document" : "documents"}, ${code(shortDigest(corpus.digest))}).`,
    "",
    ...table(
      [
        "Redactor",
        "Recall",
        "Recall clean",
        "Recall noisy",
        "Lost to noise",
        "Documents with a leak",
        "Precision",
        "Over-redaction",
        "Errors",
      ],
      rows.map((row, index) => [
        names[index] ?? "",
        recall(row),
        percent(row.recallClean),
        percent(row.recallNoisy),
        lost(row),
        `${row.leakingDocuments} of ${corpus.documents}`,
        percent(row.precision),
        percent(row.overRedaction),
        String(row.errors),
      ]),
    ),
    "",
    "### Recall by type",
    "",
    ...table(
      ["Type", ...names],
      Object.entries(comparison.byType).map(([type, values]) => [type, ...values.map(percent)]),
    ),
    "",
    "### Recall by noise",
    "",
    ...table(
      ["Noise", ...names],
      Object.entries(comparison.byNoise).map(([name, values]) => [name, ...values.map(percent)]),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

/** The comparison as JSON: two-space indent, LF, final newline. */
export function renderComparisonJson(comparison: Comparison): string {
  return `${JSON.stringify(comparison, null, 2)}\n`;
}
