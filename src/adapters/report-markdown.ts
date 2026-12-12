// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// `--format markdown` (docs/reference/reports.md): the pull request summary. Its structure is frozen by
// goldens. Tables have header rows, the verdict is a word, and there is no text or value
// from a document.

import type { Comparison } from "../domain/comparison.js";
import type { Report } from "../domain/report.js";
import { renderComparisonMarkdown } from "./comparison-render.js";
import {
  code,
  interval,
  percent,
  redactorMarkdown,
  shortDigest,
  table,
  verdict,
} from "./format.js";
import { agreementOf, failureWords } from "./report-text.js";

const MAP_WORDS: Record<Report["labels"]["map"], string> = {
  config: "map from the config",
  builtin: "built-in map",
  none: "no map",
};

function reportMarkdown(report: Report): string {
  const { summary, corpus, gate } = report;
  const lines = [
    `## redact-bench: ${verdict(gate.passed)}`,
    "",
    `Redactor ${redactorMarkdown(report.redactor)} on ${code(corpus.name)}`,
    `(${corpus.documents} ${corpus.documents === 1 ? "document" : "documents"}, ${code(shortDigest(corpus.digest))}).`,
    "",
    ...table(
      ["Metric", "Value"],
      [
        [
          "Recall (entities fully redacted)",
          `${percent(summary.recall)} (${summary.redacted} of ${summary.entities}; 95% interval ${interval(summary)})`,
        ],
        ["Partially redacted", String(summary.partial)],
        ["Missed", String(summary.missed)],
        ["Documents with a leak", `${summary.leakingDocuments} of ${summary.documents}`],
        ["Precision (characters)", percent(summary.precision)],
        ["Over-redaction", `${percent(summary.overRedaction)} of other text`],
        ["Decoys redacted", `${summary.decoyHits} of ${summary.decoys}`],
        ["Errors", String(summary.errors)],
        [
          "Label agreement",
          agreementOf(
            report.labels,
            ` found entities with a known label; ${MAP_WORDS[report.labels.map]}`,
          ),
        ],
        ["Found with no known label", String(report.labels.unlabeled)],
        ["Spans with an unknown label", String(report.labels.unknownSpans)],
      ],
    ),
    "",
    "### By type",
    "",
    ...table(
      ["Type", "Entities", "Recall", "95% interval", "Partial", "Missed", "Label agreement"],
      Object.entries(report.byType).map(([type, row]) => [
        type,
        String(row.entities),
        percent(row.recall),
        interval(row),
        String(row.partial),
        String(row.missed),
        agreementOf(row.labels),
      ]),
    ),
    "",
    "### By noise",
    "",
    ...table(
      ["Noise", "Entities", "Recall", "Caught when clean", "Lost to noise"],
      Object.entries(report.byNoise).map(([name, row]) => [
        name,
        String(row.entities),
        percent(row.recall),
        `${row.cleanRedacted} of ${row.paired}`,
        `${row.lost} (${percent(row.lostRate)})`,
      ]),
    ),
    "",
    "### Gate",
    "",
    ...(gate.passed
      ? ["- PASS: every check passed"]
      : gate.failures.map((failed) => `- FAIL ${code(failed.check)}: ${failureWords(failed)}`)),
  ];
  return `${lines.join("\n")}\n`;
}

/** A report or a comparison as markdown, ending with a newline. */
export function renderMarkdown(value: Report | Comparison): string {
  return "rows" in value ? renderComparisonMarkdown(value) : reportMarkdown(value);
}
