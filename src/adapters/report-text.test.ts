// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { scoreRun } from "../domain/scoring.js";
import { percent } from "./format.js";
import { renderJson } from "./report-json.js";
import { renderText } from "./report-text.js";

describe("percent", () => {
  it.each([
    { value: 0.3333, text: "33.3%" },
    { value: 0.2963, text: "29.6%" },
    { value: 0.0615, text: "6.2%" },
    { value: 0.0005, text: "0.1%" },
    { value: 0.0004, text: "0.0%" },
    { value: 1, text: "100.0%" },
    { value: 0, text: "0.0%" },
    { value: null, text: "none" },
  ])("writes $value as $text", ({ value, text }) => {
    // Act
    const result = percent(value);

    // Assert
    expect(result).toBe(text);
  });
});

describe("the report renderers", () => {
  const corpus = corpusOf([SPEC_DOCUMENT]);
  const predictions = [{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }];

  it("writes text as key and value lines, with the verdict as a word", () => {
    // Arrange
    const run = runOf(predictions, {
      redactor: { ...runOf([]).redactor, options: { preset: "hipaa", aggressive: true } },
    });
    const report = scoreRun(corpus, run, { gate: { recall: { min: 0.5 }, maxErrors: 0 } });

    // Act
    const text = renderText(report);

    // Assert
    const lines = text.split("\n");
    expect(text.endsWith("\n")).toBe(true);
    expect(lines.slice(0, -1).every((line) => /^[a-zA-Z_ .-]+: \S/.test(line))).toBe(true);
    expect(lines).toContain("verdict: FAIL");
    expect(lines).toContain("redactor: my-redactor 0.3.1");
    expect(lines).toContain("options: preset=hipaa, aggressive=true");
    expect(lines).toContain("digest: sha256:abababab");
    expect(lines).toContain("recall: 33.3% (1 of 3; 95% interval 6.2% to 79.2%)");
    expect(lines).toContain("gate recall: FAIL; required 50.0%, actual 33.3%");
    // No color, no table drawing, no text or values from the document.
    expect(text).not.toContain(String.fromCharCode(27));
    expect(text).not.toMatch(/[|+]|Jane|536-48|4539/);
  });

  it("shows an errors failure as counts and a redactor without a version by name", () => {
    // Arrange
    const run = runOf([{ id: SPEC_DOCUMENT.id, error: "timeout", message: "Too slow." }], {
      redactor: { ...runOf([]).redactor, version: null },
    });

    // Act
    const text = renderText(scoreRun(corpus, run));

    // Assert
    expect(text).toContain("redactor: my-redactor\n");
    expect(text).toContain("errors: 1\n");
    expect(text).toContain("gate errors: FAIL; required 0, actual 1\n");
  });

  it("writes JSON with two-space indent, LF and a final newline", () => {
    // Arrange
    const report = scoreRun(corpus, runOf(predictions));

    // Act
    const json = renderJson(report);

    // Assert
    expect(json.startsWith('{\n  "format": 2,\n  "corpus": {')).toBe(true);
    expect(json.endsWith("}\n")).toBe(true);
    expect(json).not.toContain("\r");
    expect(JSON.parse(json)).toEqual(report);
  });
});
