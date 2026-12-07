// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { compareReports } from "../domain/comparison.js";
import { scoreRun } from "../domain/scoring.js";
import { renderComparisonJson, renderComparisonText } from "./comparison-render.js";

const corpus = corpusOf([SPEC_DOCUMENT]);
const named = (name: string, version: string | null, options: Record<string, unknown> = {}) => ({
  ...runOf([]).redactor,
  name,
  version,
  options,
});
const comparison = compareReports([
  scoreRun(corpus, runOf([{ id: SPEC_DOCUMENT.id, spans: [] }], { redactor: named("noop", null) })),
  scoreRun(
    corpus,
    runOf([{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }], {
      redactor: named("my-redactor", "0.3.1", { preset: "hipaa" }),
    }),
  ),
]);

describe("renderComparisonText", () => {
  it("writes one fact per line: the corpus, each rank, then recall by type and by noise", () => {
    // Act
    const text = renderComparisonText(comparison);

    // Assert
    expect(text).toBe(
      [
        "corpus: corpus-test",
        "documents: 1",
        "digest: sha256:abababab",
        "types: CREDIT_CARD, PERSON, US_SSN",
        "redactors: 2",
        "rank 1: my-redactor 0.3.1 (preset=hipaa); recall 33.3% (95% interval 6.2% to 79.2%); recall clean none; recall noisy 33.3%; lost to noise 0 of 0 (none); documents with a leak 1 of 1; precision 60.0%; over-redaction 29.6%; errors 0",
        "rank 2: noop; recall 0.0% (95% interval 0.0% to 56.2%); recall clean none; recall noisy 0.0%; lost to noise 0 of 0 (none); documents with a leak 1 of 1; precision none; over-redaction 0.0%; errors 0",
        "type CREDIT_CARD: my-redactor 0.3.1 (preset=hipaa) 0.0%; noop 0.0%",
        "type PERSON: my-redactor 0.3.1 (preset=hipaa) 100.0%; noop 0.0%",
        "type US_SSN: my-redactor 0.3.1 (preset=hipaa) 0.0%; noop 0.0%",
        "noise none: my-redactor 0.3.1 (preset=hipaa) 100.0%; noop 0.0%",
        "noise confusable: my-redactor 0.3.1 (preset=hipaa) none; noop none",
        "noise label-split: my-redactor 0.3.1 (preset=hipaa) none; noop none",
        "noise linebreak: my-redactor 0.3.1 (preset=hipaa) 0.0%; noop 0.0%",
        "noise regroup: my-redactor 0.3.1 (preset=hipaa) 0.0%; noop 0.0%",
        "",
      ].join("\n"),
    );
  });

  it("draws no table and holds no color or value", () => {
    // Act
    const text = renderComparisonText(comparison);

    // Assert
    expect(text).not.toMatch(/[|+]/);
    expect(text).not.toContain(String.fromCharCode(27));
    expect(text).not.toMatch(/Jane|Doe|536-48|4539|Lakeshore|99213|184\.00/);
  });
});

describe("renderComparisonJson", () => {
  it("writes the comparison with two-space indent, LF and a final newline", () => {
    // Act
    const json = renderComparisonJson(comparison);

    // Assert
    expect(json.startsWith('{\n  "format": 1,\n  "corpus": {')).toBe(true);
    expect(json.endsWith("}\n")).toBe(true);
    expect(json).not.toContain("\r");
    expect(JSON.parse(json)).toEqual(comparison);
  });
});
