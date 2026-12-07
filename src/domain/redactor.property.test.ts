// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Properties of the three result modes (docs/reference/redactors.md), over generated texts and spans.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { alignMasked, alignRedacted, applySentinel, resolveResult } from "./redactor.js";
import type { Span } from "./spans.js";
import { boundaries, codePoints, OFFSET_UNITS } from "./text.js";

const SENTINEL = "";
// Few distinct characters, so a kept piece often occurs inside a removed stretch too.
const CHARACTERS = [..."ab-1 \n", "\u{1F600}", "́", "é"];

interface Sample {
  readonly text: string;
  /** Spans in code points: sorted, none empty, none overlapping; they may touch. */
  readonly spans: Span[];
}

const sample: fc.Arbitrary<Sample> = fc
  .array(
    fc.record({
      piece: fc.array(fc.constantFrom(...CHARACTERS), { minLength: 0, maxLength: 5 }),
      removed: fc.boolean(),
    }),
    { maxLength: 10 },
  )
  .map((pieces) => {
    const spans: Span[] = [];
    let text = "";
    let position = 0;
    for (const { piece, removed } of pieces) {
      text += piece.join("");
      if (removed && piece.length > 0)
        spans.push({ start: position, end: position + piece.length });
      position += piece.length;
    }
    return { text, spans };
  });

function inUtf16(text: string, spans: readonly Span[]): Span[] {
  const table = boundaries(text, "utf16");
  return spans.map(({ start, end }) => ({ start: table[start] ?? 0, end: table[end] ?? 0 }));
}

describe("redacted mode", () => {
  it("puts the sentinel back over the recovered spans and reproduces the redactor's output", () => {
    fc.assert(
      fc.property(sample, ({ text, spans }) => {
        // Arrange
        const output = applySentinel(text, inUtf16(text, spans), SENTINEL);

        // Act
        const recovered = alignRedacted(text, output, SENTINEL);

        // Assert
        expect(recovered).toBeDefined();
        expect(applySentinel(text, recovered ?? [], SENTINEL)).toBe(output);
      }),
      { numRuns: 500 },
    );
  });

  it("recovers as many spans as there are sentinels, none empty, in order", () => {
    fc.assert(
      fc.property(sample, ({ text, spans }) => {
        // Arrange
        const output = applySentinel(text, inUtf16(text, spans), SENTINEL);

        // Act
        const resolved = resolveResult(text, { redacted: output, sentinel: SENTINEL }, "utf16");

        // Assert
        expect(resolved.ok).toBe(true);
        const found = resolved.ok ? resolved.spans : [];
        expect(found).toHaveLength(spans.length);
        let previous = 0;
        for (const span of found) {
          expect(span.start).toBeGreaterThanOrEqual(previous);
          expect(span.end).toBeGreaterThan(span.start);
          previous = span.end;
        }
        expect(previous).toBeLessThanOrEqual(codePoints(text).length);
      }),
      { numRuns: 500 },
    );
  });

  it("recovers as many removed code points as the redactor removed", () => {
    fc.assert(
      fc.property(sample, ({ text, spans }) => {
        // Arrange: the total removed length is fixed by the lengths of the two strings.
        const output = applySentinel(text, inUtf16(text, spans), SENTINEL);
        const removed = spans.reduce((sum, span) => sum + span.end - span.start, 0);

        // Act
        const resolved = resolveResult(text, { redacted: output, sentinel: SENTINEL }, "utf16");

        // Assert
        const found = resolved.ok ? resolved.spans : [];
        expect(found.reduce((sum, span) => sum + span.end - span.start, 0)).toBe(removed);
      }),
      { numRuns: 500 },
    );
  });
});

describe("masked mode", () => {
  it("recovers exactly the positions that were masked", () => {
    fc.assert(
      fc.property(sample, ({ text, spans }) => {
        // Arrange
        const points = codePoints(text);
        for (const span of spans) points.fill(0x2588, span.start, span.end);
        const masked = String.fromCodePoint(...points);

        // Act
        const recovered = alignMasked(text, masked) ?? [];

        // Assert: touching spans come back merged, so compare position by position.
        const expected = new Set(spans.flatMap(({ start, end }) => range(start, end)));
        const actual = new Set(recovered.flatMap(({ start, end }) => range(start, end)));
        expect([...actual].sort((a, b) => a - b)).toEqual([...expected].sort((a, b) => a - b));
      }),
      { numRuns: 500 },
    );
  });
});

describe("spans mode", () => {
  it("gives the same code point spans whichever unit the redactor declares", () => {
    fc.assert(
      fc.property(sample, ({ text, spans }) => {
        for (const unit of OFFSET_UNITS) {
          // Arrange
          const table = boundaries(text, unit);
          const declared = spans.map(({ start, end }) => ({
            start: table[start] ?? 0,
            end: table[end] ?? 0,
          }));

          // Act
          const resolved = resolveResult(text, { spans: declared }, unit);

          // Assert
          expect(resolved).toEqual({ ok: true, spans });
        }
      }),
      { numRuns: 300 },
    );
  });
});

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start }, (_, index) => start + index);
}
