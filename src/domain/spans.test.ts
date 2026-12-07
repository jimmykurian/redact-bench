// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  compareSpans,
  countCovered,
  coverageMask,
  spansOverlap,
  toCodePointSpans,
  unionSpans,
} from "./spans.js";
import { significantMask } from "./text.js";

const ASTRAL = "\u{1F600} SSN 536-48-1297";

describe("toCodePointSpans", () => {
  it.each([
    { unit: "codepoint", span: { start: 6, end: 17 } },
    { unit: "utf16", span: { start: 7, end: 18 } },
    { unit: "utf8", span: { start: 9, end: 20 } },
  ] as const)(
    "converts the SSN of docs/reference/corpus-format.md from $unit",
    ({ unit, span }) => {
      // Act
      const converted = toCodePointSpans(ASTRAL, [span], unit);

      // Assert
      expect(converted).toEqual({ ok: true, spans: [{ start: 6, end: 17 }] });
    },
  );

  it("keeps the other fields of a span and drops a zero-length span", () => {
    // Arrange
    const spans = [
      { start: 3, end: 3, label: "EMPTY" },
      { start: 7, end: 18, label: "SSN" },
    ];

    // Act
    const converted = toCodePointSpans(ASTRAL, spans, "utf16");

    // Assert
    expect(converted).toEqual({ ok: true, spans: [{ start: 6, end: 17, label: "SSN" }] });
  });

  it.each([
    { name: "inside a character", span: { start: 1, end: 5 }, problem: "inside-a-character" },
    { name: "past the text", span: { start: 7, end: 19 }, problem: "out-of-range" },
    { name: "before the text", span: { start: -1, end: 4 }, problem: "out-of-range" },
    { name: "reversed", span: { start: 9, end: 7 }, problem: "reversed" },
    { name: "a fraction", span: { start: 2.5, end: 7 }, problem: "not-an-integer" },
  ])("stops on a span $name", ({ span, problem }) => {
    // Act
    const converted = toCodePointSpans(ASTRAL, [{ start: 2, end: 3 }, span], "utf16");

    // Assert
    expect(converted).toEqual({ ok: false, index: 1, problem });
  });
});

describe("span sets", () => {
  it.each([
    { name: "nothing", spans: [], union: [] },
    {
      name: "overlapping spans",
      spans: [
        { start: 4, end: 9 },
        { start: 0, end: 5 },
      ],
      union: [{ start: 0, end: 9 }],
    },
    {
      name: "touching spans",
      spans: [
        { start: 0, end: 3 },
        { start: 3, end: 6 },
      ],
      union: [{ start: 0, end: 6 }],
    },
    {
      name: "separate spans, out of order",
      spans: [
        { start: 7, end: 9 },
        { start: 0, end: 2 },
        { start: 7, end: 8 },
      ],
      union: [
        { start: 0, end: 2 },
        { start: 7, end: 9 },
      ],
    },
    { name: "an empty span", spans: [{ start: 3, end: 3 }], union: [] },
  ])("unions $name", ({ spans, union }) => {
    // Act
    const result = unionSpans(spans);

    // Assert
    expect(result).toEqual(union);
  });

  it.each([
    { a: { start: 0, end: 3 }, b: { start: 2, end: 5 }, overlap: true },
    { a: { start: 0, end: 3 }, b: { start: 3, end: 5 }, overlap: false },
    { a: { start: 4, end: 6 }, b: { start: 0, end: 9 }, overlap: true },
  ])("says [$a.start, $a.end) and [$b.start, $b.end) overlap: $overlap", ({ a, b, overlap }) => {
    // Act
    const result = [spansOverlap(a, b), spansOverlap(b, a)];

    // Assert
    expect(result).toEqual([overlap, overlap]);
  });

  it("orders spans by start, then by end", () => {
    // Arrange
    const spans = [
      { start: 3, end: 9 },
      { start: 0, end: 4 },
      { start: 3, end: 5 },
    ];

    // Act
    const sorted = [...spans].sort(compareSpans);

    // Assert
    expect(sorted.map((span) => `${span.start}-${span.end}`)).toEqual(["0-4", "3-5", "3-9"]);
  });

  it("builds a coverage mask and ignores what lies outside the text", () => {
    // Act
    const mask = coverageMask(6, [
      { start: 1, end: 3 },
      { start: 5, end: 40 },
    ]);

    // Assert
    expect([...mask].join("")).toBe("011001");
  });

  it("counts covered significant positions once, even under repeated spans", () => {
    // Arrange: `536-48-` covered out of `536-48-1297`.
    const text = "SSN: 536-48-1297";
    const significant = significantMask(text);
    const covered = coverageMask(text.length, [{ start: 5, end: 12 }]);
    const entity = [
      { start: 5, end: 16 },
      { start: 5, end: 16 },
    ];

    // Act
    const count = countCovered(entity, covered, significant);
    const size = countCovered(entity, significant, significant);

    // Assert
    expect([count, size]).toEqual([5, 9]);
  });
});
