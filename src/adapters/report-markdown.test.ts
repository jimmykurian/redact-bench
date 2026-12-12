// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { compareReports } from "../domain/comparison.js";
import { scoreRun } from "../domain/scoring.js";
import { renderMarkdown } from "./report-markdown.js";

const corpus = corpusOf([SPEC_DOCUMENT]);
const run = runOf([{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }], {
  redactor: { ...runOf([]).redactor, options: { preset: "hipaa" } },
});

describe("renderMarkdown, for a report", () => {
  it("writes the structure of docs/reference/reports.md for the report of docs/reference/scoring.md", () => {
    // Arrange
    const report = scoreRun(corpus, run, {
      gate: { recall: { min: 0.5, byType: { US_SSN: 1 } } },
    });

    // Act
    const markdown = renderMarkdown(report);

    // Assert
    expect(markdown).toBe(
      [
        "## redact-bench: FAIL",
        "",
        "Redactor `my-redactor` 0.3.1 (`preset=hipaa`) on `corpus-test`",
        "(1 document, `sha256:abababab`).",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        "| Recall (entities fully redacted) | 33.3% (1 of 3; 95% interval 6.2% to 79.2%) |",
        "| Partially redacted | 1 |",
        "| Missed | 1 |",
        "| Documents with a leak | 1 of 1 |",
        "| Precision (characters) | 60.0% |",
        "| Over-redaction | 29.6% of other text |",
        "| Decoys redacted | 1 of 2 |",
        "| Errors | 0 |",
        "| Label agreement | none (0 of 0 found entities with a known label; no map) |",
        "| Found with no known label | 2 |",
        "| Spans with an unknown label | 0 |",
        "",
        "### By type",
        "",
        "| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |",
        "| --- | --- | --- | --- | --- | --- | --- |",
        "| CREDIT_CARD | 1 | 0.0% | 0.0% to 79.4% | 0 | 1 | none (0 of 0) |",
        "| PERSON | 1 | 100.0% | 20.7% to 100.0% | 0 | 0 | none (0 of 0) |",
        "| US_SSN | 1 | 0.0% | 0.0% to 79.4% | 1 | 0 | none (0 of 0) |",
        "",
        "### By noise",
        "",
        "| Noise | Entities | Recall | Caught when clean | Lost to noise |",
        "| --- | --- | --- | --- | --- |",
        "| none | 1 | 100.0% | 0 of 0 | 0 (none) |",
        "| confusable | 0 | none | 0 of 0 | 0 (none) |",
        "| label-split | 0 | none | 0 of 0 | 0 (none) |",
        "| linebreak | 1 | 0.0% | 0 of 0 | 0 (none) |",
        "| regroup | 1 | 0.0% | 0 of 0 | 0 (none) |",
        "",
        "### Gate",
        "",
        "- FAIL `recall`: required 50.0%, actual 33.3%",
        "- FAIL `recall.byType.US_SSN`: required 100.0%, actual 0.0%",
        "",
      ].join("\n"),
    );
  });

  it("says where the label map came from in words", () => {
    // Arrange
    const builtin = runOf(
      [{ id: SPEC_DOCUMENT.id, spans: [{ start: 47, end: 59, label: "SSN" }] }],
      {
        redactor: { ...runOf([]).redactor, name: "regex-baseline", kind: "builtin" },
      },
    );

    // Act
    const markdown = renderMarkdown(scoreRun(corpus, builtin));

    // Assert
    expect(markdown).toContain(
      "| Label agreement | 100.0% (1 of 1 found entities with a known label; built-in map) |",
    );
    expect(markdown).toContain(
      "| US_SSN | 1 | 100.0% | 20.7% to 100.0% | 0 | 0 | 100.0% (1 of 1) |",
    );
  });

  it("says PASS in words when no check failed, and shows an errors failure as counts", () => {
    // Arrange
    const errored = runOf([{ id: SPEC_DOCUMENT.id, error: "timeout", message: "Too slow." }], {
      redactor: { ...runOf([]).redactor, version: null },
    });

    // Act
    const passed = renderMarkdown(scoreRun(corpus, run));
    const failed = renderMarkdown(scoreRun(corpus, errored));

    // Assert
    expect(passed).toContain("## redact-bench: PASS\n");
    expect(passed.endsWith("### Gate\n\n- PASS: every check passed\n")).toBe(true);
    expect(failed).toContain("Redactor `my-redactor` on `corpus-test`\n");
    expect(failed.endsWith("- FAIL `errors`: required 0, actual 1\n")).toBe(true);
  });

  it("holds no color, no text and no value from the document", () => {
    // Act
    const markdown = renderMarkdown(scoreRun(corpus, run));

    // Assert
    expect(markdown).not.toContain(String.fromCharCode(27));
    expect(markdown).not.toContain("\r");
    expect(markdown).not.toMatch(/Jane|Doe|536-48|1297|4539|6467|Lakeshore|99213|184/);
  });
});

describe("renderMarkdown, for a comparison", () => {
  it("writes the leaderboard, then recall by type and by noise with one column per run", () => {
    // Arrange
    const nothing = runOf([{ id: SPEC_DOCUMENT.id, spans: [] }], {
      redactor: { ...runOf([]).redactor, name: "noop", version: null },
    });
    const comparison = compareReports([scoreRun(corpus, nothing), scoreRun(corpus, run)]);

    // Act
    const markdown = renderMarkdown(comparison);

    // Assert
    expect(markdown).toBe(
      [
        "## redact-bench: comparison",
        "",
        "2 redactors on `corpus-test`",
        "(1 document, `sha256:abababab`).",
        "",
        "| Redactor | Recall | Recall clean | Recall noisy | Lost to noise | Documents with a leak | Precision | Over-redaction | Errors |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "| `my-redactor` 0.3.1 (`preset=hipaa`) | 33.3% (95% interval 6.2% to 79.2%) | none | 33.3% | 0 of 0 (none) | 1 of 1 | 60.0% | 29.6% | 0 |",
        "| `noop` | 0.0% (95% interval 0.0% to 56.2%) | none | 0.0% | 0 of 0 (none) | 1 of 1 | none | 0.0% | 0 |",
        "",
        "### Recall by type",
        "",
        "| Type | `my-redactor` 0.3.1 (`preset=hipaa`) | `noop` |",
        "| --- | --- | --- |",
        "| CREDIT_CARD | 0.0% | 0.0% |",
        "| PERSON | 100.0% | 0.0% |",
        "| US_SSN | 0.0% | 0.0% |",
        "",
        "### Recall by noise",
        "",
        "| Noise | `my-redactor` 0.3.1 (`preset=hipaa`) | `noop` |",
        "| --- | --- | --- |",
        "| none | 100.0% | 0.0% |",
        "| confusable | none | none |",
        "| label-split | none | none |",
        "| linebreak | 0.0% | 0.0% |",
        "| regroup | 0.0% | 0.0% |",
        "",
      ].join("\n"),
    );
  });
});
